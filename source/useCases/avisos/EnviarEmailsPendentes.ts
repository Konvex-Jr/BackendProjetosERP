import StatusTarefa from "../../domain/enum/StatusTarefa";
import { EmailPendente, TipoEmail } from "../../domain/interfaces/EmailPendenteRepositoryInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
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

    async processar(agora: Date): Promise<ResultadoEnvio> {
        return this.factory.emTransacao(async (tx) => {
            const resultado: ResultadoEnvio = { enviados: 0, descartados: 0, falhas: 0 };
            const fila = tx.criarEmailPendenteRepository();
            for (const email of await fila.pendentes(LOTE)) {
                const montado = await this.montar(tx, email);
                if (!montado) {
                    await fila.descartar(email.codigo, agora);
                    resultado.descartados++;
                    continue;
                }
                try {
                    await tx.criarEnvioEmail().enviar(montado);
                    await fila.marcarEnviado(email.codigo, agora);
                    resultado.enviados++;
                } catch (erro) {
                    resultado.falhas++;
                    const mensagem = erro instanceof Error ? erro.message : String(erro);
                    const tentativas = await fila.registrarFalha(email.codigo, mensagem);
                    if (tentativas >= MAX_TENTATIVAS) {
                        await fila.descartar(email.codigo, agora);
                        resultado.descartados++;
                        // Sem corpo nem e-mail da pessoa no log.
                        console.error(`E-mail de aviso ${email.codigo} descartado depois de ${tentativas} falhas: ${mensagem}`);
                    }
                }
            }
            return resultado;
        });
    }

    /** Apaga da fila o que foi enviado ou descartado há mais de 30 dias. */
    async limpar(agora: Date): Promise<number> {
        return this.factory.criarEmailPendenteRepository().apagarAntigos(new Date(agora.getTime() - 30 * DIA_MS));
    }

    /** Null = não se deve mais enviar. */
    private async montar(tx: RepositoryFactoryInterface, email: EmailPendente) {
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
        }

        const autor = email.codigoAutor ? await tx.criarUsuarioRepository().buscarPorCodigo(email.codigoAutor) : null;
        const texto = emailAviso(email.tipo, {
            nomeAutor: autor?.nome ?? null,
            titulo: tarefa.titulo,
            projeto: tarefa.projeto.nome,
            prazo: tarefa.dataFim,
            codigoTarefa: tarefa.codigo,
            appUrl: this.appUrl,
        });
        return { para: usuario.email, ...texto };
    }
}
