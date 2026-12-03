import Reuniao from "../../domain/entity/Reuniao";
import { DadosEvento, ErroGoogle } from "../../domain/interfaces/GoogleAgendaInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { idDoEvento } from "../../infra/google/eventoGoogle";
import { acessoDe, googleDisponivel, marcarParaReconectar } from "../google/acessoGoogle";

/** Tempo total de uma gravação ou exclusão no Google, renovação da chave incluída (desenho 5.10 item 5). */
export const LIMITE_GRAVACAO_GOOGLE_MS = 5000;

/** O que a resposta de uma reunião diz sobre o Google. */
export type GoogleDaReuniao = "gravada" | "falhou" | "sem_conexao" | "indisponivel" | "nao_gravada";
/** O que a resposta da exclusão diz sobre o Google. */
export type GoogleDaExclusao = "excluida" | "falhou" | "sem_conexao" | "nao_gravada" | "indisponivel";

/** Resultado de uma ida ao Google com a chave de quem criou. */
type Tentativa = "ok" | "falhou" | "sem_conexao" | "indisponivel";

const MINUTO = 60_000;

/** Reunião já gravada no Google: só nesse caso editar e excluir chamam o Google (desenho 5.10 item 2). */
export const jaNoGoogle = (r: Reuniao) => r.googleEstado === "em_dia" || r.googleEstado === "pendente";

/** Evento do Google a partir da reunião: convidados são os participantes, menos quem criou (o dono da agenda). */
export function eventoDaReuniao(r: Reuniao): DadosEvento {
    const doCriador = new Set(
        r.participantes.filter((p) => p.codigo === r.criadoPor.codigo).map((p) => String(p.email ?? "").toLowerCase()),
    );
    const convidados = [
        ...new Set(
            r.participantes
                .filter((p) => p.codigo !== r.criadoPor.codigo)
                .map((p) =>
                    String(p.email ?? "")
                        .trim()
                        .toLowerCase(),
                )
                .filter((email) => email && !doCriador.has(email)),
        ),
    ];
    const inicio = r.inicio;
    return {
        id: idDoEvento(r.codigo),
        titulo: r.titulo,
        descricao: r.descricao,
        local: r.local,
        inicio,
        fim: new Date(inicio.getTime() + r.duracaoMinutos * MINUTO),
        convidados,
        erpReuniao: r.codigo,
    };
}

/** Convite de novo aos participantes só quando muda o que importa para eles (desenho 5.10 item 7). */
export function mudancaAvisavel(antes: Reuniao, depois: Reuniao): boolean {
    const codigos = (r: Reuniao) => [...new Set(r.participantes.map((p) => p.codigo))].sort().join(",");
    return (
        antes.data.getTime() !== depois.data.getTime() ||
        antes.hora !== depois.hora ||
        antes.duracaoMinutos !== depois.duracaoMinutos ||
        antes.local !== depois.local ||
        codigos(antes) !== codigos(depois)
    );
}

/**
 * Ida ao Google de uma reunião: sempre com a chave de QUEM CRIOU (mesmo quando a gestão altera), sempre
 * depois de a operação estar gravada no banco do ERP, e nunca lança. Erro, demora ou exceção qualquer viram
 * `falhou`, sem texto nem dado do Google.
 */
export default class ReuniaoNoGoogle {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly limiteMs: number = LIMITE_GRAVACAO_GOOGLE_MS,
    ) {}

    /** Grava (cria ou atualiza) o evento e devolve o estado novo da reunião e o resultado para a resposta. */
    async gravar(r: Reuniao, avisar: boolean): Promise<{ estado: Reuniao["googleEstado"]; google: GoogleDaReuniao }> {
        const { tentativa, talvezChegou } = await this.comChaveDeQuemCriou(r, (token, restante) =>
            this.factory.criarGoogleAgenda().gravar(token, eventoDaReuniao(r), avisar, restante),
        );
        if (tentativa === "ok") {
            // Sem o estado no banco, o ERP não saberia que o evento existe: vai como falhou, e tentar de novo é seguro
            // (o mesmo id vira atualização no Google).
            if (await this.definirEstado(r, "em_dia")) return { estado: "em_dia", google: "gravada" };
            return { estado: r.googleEstado, google: "falhou" };
        }
        // `pendente` = pode haver no Google um evento diferente da reunião. Vale para o evento que já existia e
        // não foi atualizado (falha, quem criou sem chave, recurso desligado) e para a reunião `nunca` cujo
        // pedido saiu e ficou sem resposta: o Google pode ter gravado, e só `pendente` faz a exclusão apagar.
        const pendente = (jaNoGoogle(r) || talvezChegou) && (await this.definirEstado(r, "pendente"));
        return { estado: pendente ? "pendente" : r.googleEstado, google: tentativa };
    }

    /** Apaga o evento da reunião que acabou de sair do ERP. */
    async excluir(r: Reuniao): Promise<GoogleDaExclusao> {
        if (!jaNoGoogle(r)) return "nao_gravada";
        const { tentativa } = await this.comChaveDeQuemCriou(r, (token, restante) =>
            this.factory.criarGoogleAgenda().excluir(token, idDoEvento(r.codigo), restante),
        );
        return tentativa === "ok" ? "excluida" : tentativa;
    }

    /**
     * O que a ficha mostra, sem chamar o Google: a situação gravada e, para reunião nunca gravada, só o que
     * está no banco sobre a conta de quem criou (sem renovar chave).
     */
    async situacao(r: Reuniao): Promise<GoogleDaReuniao> {
        if (r.googleEstado === "em_dia") return "gravada";
        if (r.googleEstado === "pendente") return "falhou";
        if (!googleDisponivel(this.factory)) return "indisponivel";
        try {
            const conta = await this.factory.criarGoogleContaRepository().buscar(r.criadoPor.codigo);
            return conta && !conta.precisaReconectar ? "nao_gravada" : "sem_conexao";
        } catch {
            return "sem_conexao";
        }
    }

    /**
     * Pega a chave de quem criou e executa `acao` com o tempo que sobra do prazo. O relógio corta a operação
     * inteira no prazo, inclusive uma renovação de chave lenta (que não recebe limite próprio).
     * `talvezChegou`: o pedido saiu e não deu certo sem o Google dizer que recusou a chave (demora, rede, erro).
     */
    private async comChaveDeQuemCriou(
        r: Reuniao,
        acao: (accessToken: string, restanteMs: number) => Promise<void>,
    ): Promise<{ tentativa: Tentativa; talvezChegou: boolean }> {
        const prazo = Date.now() + this.limiteMs;
        const criador = r.criadoPor.codigo;
        let saiu = false;
        const tentar = async (): Promise<Tentativa> => {
            const acesso = await acessoDe(this.factory, criador);
            if (acesso.situacao === "indisponivel") return "indisponivel";
            if (acesso.situacao !== "ok") return "sem_conexao";
            const restante = prazo - Date.now();
            if (restante <= 0) return "falhou";
            try {
                saiu = true;
                await acao(acesso.accessToken!, restante);
                return "ok";
            } catch (erro) {
                if (erro instanceof ErroGoogle && erro.tipo === "reconectar") {
                    // Chave recusada: o Google respondeu, nada foi gravado.
                    saiu = false;
                    await marcarParaReconectar(this.factory, criador);
                }
                return "falhou";
            }
        };
        let relogio: NodeJS.Timeout | undefined;
        const tentativa = tentar().catch((): Tentativa => "falhou");
        const esgotou = new Promise<Tentativa>((resolver) => {
            relogio = setTimeout(() => resolver("falhou"), this.limiteMs);
        });
        try {
            const resultado = await Promise.race([tentativa, esgotou]);
            return { tentativa: resultado, talvezChegou: resultado === "falhou" && saiu };
        } finally {
            clearTimeout(relogio);
        }
    }

    /** Grava o estado e diz se gravou; problema no banco aqui não desfaz a operação já gravada no ERP. */
    private async definirEstado(r: Reuniao, estado: Reuniao["googleEstado"]): Promise<boolean> {
        try {
            await this.factory.criarReuniaoRepository().definirGoogleEstado(r.codigo, estado);
            return true;
        } catch {
            return false;
        }
    }
}
