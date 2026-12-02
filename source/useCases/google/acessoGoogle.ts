import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroGoogle } from "../../domain/interfaces/GoogleAgendaInterface";
import { chaveValida, decifrar } from "../../shared/seguranca/cifra";

export type SituacaoGoogle = "indisponivel" | "desconectado" | "reconectar" | "ok";

/** A chave de acesso é reaproveitada até 60 s antes de vencer. */
const FOLGA_MS = 60_000;

interface AcessoGuardado {
    /** Refresh token cifrado de onde a chave saiu: se a conta foi trocada, o valor muda e a chave não serve. */
    origem: string;
    accessToken: string;
    expiraEm: number;
}

/**
 * Chaves de acesso só em memória (desenho 5.3), por pessoa. Nunca vão para o banco, log ou resposta.
 * Valem só para a mesma linha de `google_contas` que as gerou (`origem`), então uma conta apagada ou
 * trocada em outro processo não reaproveita a chave antiga.
 */
const acessos = new Map<string, AcessoGuardado>();

/** A chave de cifra do servidor; sem ela (ou inválida) o recurso fica desligado. */
export function chaveDosTokens(): string | null {
    const chave = process.env.GOOGLE_CHAVE_TOKENS;
    return chaveValida(chave) ? chave! : null;
}

/** Recurso ligado: porta do Google configurada e chave de cifra válida. */
export function googleDisponivel(factory: RepositoryFactoryInterface): boolean {
    return factory.criarGoogleAgenda().disponivel && chaveDosTokens() !== null;
}

export function esquecerAcesso(usuarioCodigo: string): void {
    acessos.delete(usuarioCodigo);
}

/** Para os testes: nada sobrevive de um caso para o outro. */
export function esquecerTodosAcessos(): void {
    acessos.clear();
}

/** O Google recusou a chave no meio do uso: só conectando de novo. Marca a conta e esquece a chave guardada. */
export async function marcarParaReconectar(factory: RepositoryFactoryInterface, usuarioCodigo: string): Promise<void> {
    esquecerAcesso(usuarioCodigo);
    await factory.criarGoogleContaRepository().marcarReconectar(usuarioCodigo);
}

/**
 * Chave de acesso da pessoa para chamar o Google. Renovação recusada (`invalid_grant`) ou refresh token
 * que não se decifra marca a conta para reconectar. Lança `ErroGoogle("falhou")` quando o Google não
 * responde (quem chama decide o que mostrar).
 */
export async function acessoDe(
    factory: RepositoryFactoryInterface,
    usuarioCodigo: string,
): Promise<{ situacao: SituacaoGoogle; accessToken?: string; email?: string }> {
    const chave = chaveDosTokens();
    const google = factory.criarGoogleAgenda();
    if (!google.disponivel || !chave) return { situacao: "indisponivel" };
    const contas = factory.criarGoogleContaRepository();
    const conta = await contas.buscar(usuarioCodigo);
    if (!conta) {
        esquecerAcesso(usuarioCodigo);
        return { situacao: "desconectado" };
    }
    if (conta.precisaReconectar) {
        esquecerAcesso(usuarioCodigo);
        return { situacao: "reconectar", email: conta.email };
    }
    const guardado = acessos.get(usuarioCodigo);
    if (guardado && guardado.origem === conta.refreshToken && guardado.expiraEm - FOLGA_MS > Date.now()) {
        return { situacao: "ok", accessToken: guardado.accessToken, email: conta.email };
    }

    let refreshToken: string;
    try {
        refreshToken = decifrar(conta.refreshToken, chave, usuarioCodigo);
    } catch {
        // Chave de cifra trocada no servidor ou valor adulterado: só conectando de novo.
        await contas.marcarReconectar(usuarioCodigo);
        esquecerAcesso(usuarioCodigo);
        return { situacao: "reconectar", email: conta.email };
    }
    try {
        const { accessToken, expiraEm } = await google.renovar(refreshToken);
        acessos.set(usuarioCodigo, { origem: conta.refreshToken, accessToken, expiraEm: expiraEm.getTime() });
        return { situacao: "ok", accessToken, email: conta.email };
    } catch (erro) {
        esquecerAcesso(usuarioCodigo);
        if (erro instanceof ErroGoogle && erro.tipo === "reconectar") {
            await contas.marcarReconectar(usuarioCodigo);
            return { situacao: "reconectar", email: conta.email };
        }
        throw new ErroGoogle("falhou");
    }
}

/**
 * Apaga a conta Google da pessoa (dentro da transação de quem chama) e devolve a função que revoga a chave
 * no Google, para chamar depois do COMMIT (como os arquivos da 24b): se a transação desfaz, nada foi
 * revogado. A função nunca lança; sem conta, sem chave de cifra ou valor que não se decifra, não faz nada.
 */
export async function removerContaGoogle(factory: RepositoryFactoryInterface, usuarioCodigo: string): Promise<() => Promise<void>> {
    const conta = await factory.criarGoogleContaRepository().apagar(usuarioCodigo);
    esquecerAcesso(usuarioCodigo);
    if (!conta) return async () => {};
    const google = factory.criarGoogleAgenda();
    return async () => {
        // Tudo a tempo de execução: o valor decifrado não fica guardado em lugar nenhum.
        esquecerAcesso(usuarioCodigo);
        const chave = chaveDosTokens();
        if (!chave) return;
        try {
            await google.revogar(decifrar(conta.refreshToken, chave, usuarioCodigo));
        } catch {
            // Melhor esforço: a linha já saiu do banco, e uma chave sem uso perde a validade no Google.
        }
    };
}
