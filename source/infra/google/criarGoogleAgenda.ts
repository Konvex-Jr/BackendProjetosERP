import GoogleAgendaInterface, { ErroGoogle } from "../../domain/interfaces/GoogleAgendaInterface";
import { chaveValida } from "../../shared/seguranca/cifra";
import GoogleAgendaReal from "./GoogleAgendaReal";
import GoogleAgendaSimulada from "./GoogleAgendaSimulada";

/** Recurso desligado (falta configuração): tudo falha com `falhou`, e `disponivel` avisa as telas. */
class GoogleAgendaIndisponivel implements GoogleAgendaInterface {
    readonly disponivel = false;

    urlConsentimento(): string {
        throw new ErroGoogle("falhou");
    }
    async trocarCodigo(): Promise<never> {
        throw new ErroGoogle("falhou");
    }
    async renovar(): Promise<never> {
        throw new ErroGoogle("falhou");
    }
    /** Nunca lança (contrato da porta): sem configuração não há o que revogar. */
    async revogar(): Promise<void> {}
    async listar(): Promise<never> {
        throw new ErroGoogle("falhou");
    }
    async gravar(): Promise<never> {
        throw new ErroGoogle("falhou");
    }
    async excluir(): Promise<never> {
        throw new ErroGoogle("falhou");
    }
}

export { GoogleAgendaIndisponivel };

/**
 * `GOOGLE_SIMULADO=1` (fora de produção) → simulado; as quatro variáveis do Google (a chave de cifra
 * precisa ser válida) → real; senão → desligado.
 */
export default function criarGoogleAgenda(env: NodeJS.ProcessEnv = process.env): GoogleAgendaInterface {
    if (env.GOOGLE_SIMULADO === "1" && env.NODE_ENV !== "production") return new GoogleAgendaSimulada(env.GOOGLE_RETORNO_URL || undefined);
    const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_RETORNO_URL: retornoUrl } = env;
    if (clientId && clientSecret && retornoUrl && chaveValida(env.GOOGLE_CHAVE_TOKENS)) {
        const dominio = (env.EMAIL_DOMINIO ?? "").trim().toLowerCase().replace(/^@/, "") || "konvexjr.com.br";
        return new GoogleAgendaReal({ clientId, clientSecret, retornoUrl, dominio });
    }
    return new GoogleAgendaIndisponivel();
}
