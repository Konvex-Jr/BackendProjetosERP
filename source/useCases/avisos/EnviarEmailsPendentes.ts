import StatusTarefa from "../../domain/enum/StatusTarefa";
import { EmailPendente, TipoEmail } from "../../domain/interfaces/EmailPendenteRepositoryInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { diaNoFuso } from "../../shared/datas";
import { permissoesEfetivas } from "../../shared/seguranca/permissoesEfetivas";
import { acessoAoProjeto } from "../../shared/seguranca/visibilidadeProjetos";
import { emailAviso } from "./textosAviso";

const LOTE = 20;
const MAX_TENTATIVAS = 5;
const DIA_MS = 86_400_000;
const TIPOS_DE_PRAZO: TipoEmail[] = ["tarefa_vence_amanha", "tarefa_atrasou"];

export interface ResultadoEnvio {
    enviados: number;
    descartados: number;
    falhas: number;
}

/**
 * Sessão 32c: envia a fila de e-mails de aviso. Cada linha é reconferida na hora do envio (a pessoa pode ter saído,
 * desligado os e-mails, perdido o acesso; a tarefa pode ter ido para a lixeira ou mudado de prazo). O lote roda numa
 * transação: o lock das linhas fica até marcar cada uma, então duas instâncias não enviam o mesmo e-mail.
 */
export default class EnviarEmailsPendentes {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly appUrl: string,
    ) {}

    /**
     * Uma transação por e-mail: um erro no meio não desfaz o `marcarEnviado` dos que já saíram (seria e-mail em dobro).
     * Até 20 voltas; a linha que falhou continua na fila, então cada volta pula as já vistas nesta chamada.
     */
    async processar(agora: Date): Promise<ResultadoEnvio> {
        const resultado: ResultadoEnvio = { enviados: 0, descartados: 0, falhas: 0 };
        const vistos = new Set<string>();
        for (let i = 0; i < LOTE; i++) {
            let atual: string | null = null;
            try {
                const fim = await this.factory.emTransacao(async (tx) => {
                    const fila = tx.criarEmailPendenteRepository();
                    const email = (await fila.pendentes(vistos.size + 1)).find((e) => !vistos.has(e.codigo));
                    if (!email) return true;
                    atual = email.codigo;
                    vistos.add(email.codigo);
                    await this.tratar(tx, email, agora, resultado);
                    return false;
                });
                if (fim) break;
            } catch (erro) {
                if (!atual) {
                    console.error(`Falha ao ler a fila de e-mails: ${mensagemDe(erro)}`);
                    break;
                }
                try {
                    await this.registrarFalha(this.factory, atual, mensagemDe(erro), agora, resultado);
                } catch (erro2) {
                    console.error(`Falha ao registrar o erro do e-mail ${atual}: ${mensagemDe(erro2)}`);
                    break;
                }
            }
        }
        return resultado;
    }

    private async tratar(tx: RepositoryFactoryInterface, email: EmailPendente, agora: Date, resultado: ResultadoEnvio) {
        const fila = tx.criarEmailPendenteRepository();
        const montado = await this.montar(tx, email, agora);
        if (!montado) {
            await fila.descartar(email.codigo, agora);
            resultado.descartados++;
            return;
        }
        try {
            await tx.criarEnvioEmail().enviar(montado);
        } catch (erro) {
            await this.registrarFalha(tx, email.codigo, mensagemDe(erro), agora, resultado);
            return;
        }
        await fila.marcarEnviado(email.codigo, agora);
        resultado.enviados++;
    }

    private async registrarFalha(f: RepositoryFactoryInterface, codigo: string, mensagem: string, agora: Date, resultado: ResultadoEnvio) {
        const fila = f.criarEmailPendenteRepository();
        const tentativas = await fila.registrarFalha(codigo, mensagem);
        resultado.falhas++;
        if (tentativas >= MAX_TENTATIVAS) {
            await fila.descartar(codigo, agora);
            resultado.descartados++;
            // Sem corpo nem e-mail da pessoa no log.
            console.error(`E-mail de aviso ${codigo} descartado depois de ${tentativas} falhas: ${mensagem}`);
        }
    }

    /** Apaga da fila o que foi enviado ou descartado há mais de 30 dias. */
    async limpar(agora: Date): Promise<number> {
        return this.factory.criarEmailPendenteRepository().apagarAntigos(new Date(agora.getTime() - 30 * DIA_MS));
    }

    /** Null = não se deve mais enviar. */
    private async montar(tx: RepositoryFactoryInterface, email: EmailPendente, agora: Date) {
        const usuario = await tx.criarUsuarioRepository().buscarPorCodigo(email.codigoUsuario);
        if (!usuario || !usuario.ativo || !usuario.naEj || usuario.convitePendente || !usuario.avisosEmail) return null;

        const tarefa = await tx.criarTarefaRepository().buscarPorCodigo(email.codigoTarefa);
        if (!tarefa || !tarefa.projeto) return null;

        const { permissoes, cargo, cargoEmProjetos } = await permissoesEfetivas(usuario, tx);
        if (
            acessoAoProjeto({ codigo: usuario.codigo, status: usuario.status, permissoes, cargo, cargoEmProjetos }, tarefa.projeto) !==
            "completo"
        ) {
            return null;
        }

        if (TIPOS_DE_PRAZO.includes(email.tipo)) {
            if (tarefa.status === StatusTarefa.CONCLUIDA || tarefa.status === StatusTarefa.ANALISE) return null;
            if (!tarefa.projeto.ativo) return null;
            if (!email.diaPrazo || tarefa.dataFim.toISOString().slice(0, 10) !== email.diaPrazo.toISOString().slice(0, 10)) return null;
            // Fila parada (SMTP fora por dias): "vence amanhã" ou "atrasou" de outro dia já não é verdade.
            const hoje = diaNoFuso(agora).getTime();
            const esperado = new Date(email.tipo === "tarefa_vence_amanha" ? hoje + DIA_MS : hoje - DIA_MS);
            if (email.diaPrazo.toISOString().slice(0, 10) !== esperado.toISOString().slice(0, 10)) return null;
        }

        const autor = email.codigoAutor ? await tx.criarUsuarioRepository().buscarPorCodigo(email.codigoAutor) : null;
        const texto = emailAviso(email.tipo, {
            nomeAutor: autor ? autor.nomeExibicao || autor.nome : null,
            titulo: tarefa.titulo,
            projeto: tarefa.projeto.nome,
            prazo: tarefa.dataFim,
            codigoTarefa: tarefa.codigo,
            codigoProjeto: tarefa.projeto.codigo,
            appUrl: this.appUrl,
        });
        return { para: usuario.email, ...texto };
    }
}

function mensagemDe(erro: unknown): string {
    return erro instanceof Error ? erro.message : String(erro);
}
