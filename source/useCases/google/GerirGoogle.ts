import { randomBytes } from "crypto";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import GoogleAgendaInterface, { ESCOPO_AGENDA } from "../../domain/interfaces/GoogleAgendaInterface";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { cifrar } from "../../shared/seguranca/cifra";
import { chaveDosTokens, esquecerAcesso, googleDisponivel, removerContaGoogle } from "./acessoGoogle";

/** Motivo levado de volta à tela em `?google=`. Nunca leva detalhe técnico. */
export type MotivoRetorno = "ok" | "cancelado" | "outra_conta" | "fora_do_dominio" | "sem_permissao" | "expirado" | "falhou";

/** O estado é aleatório e curto; algo muito maior nem vai ao banco. */
const TAMANHO_MAXIMO_ESTADO = 200;

/** Endereço da tela do perfil, sempre a partir do `APP_URL` (nunca do pedido: sem redirecionamento aberto). */
export function destinoDoRetorno(motivo: MotivoRetorno): string {
    const base = (process.env.APP_URL || "http://localhost:5173").replace(/\/+$/, "");
    return `${base}/#/perfil?google=${motivo}`;
}

/** Domínio aceito: o de `EMAIL_DOMINIO`; sem ele, o do e-mail de login da pessoa. */
function dominioAceito(emailLogin: string): string {
    const configurado = (process.env.EMAIL_DOMINIO ?? "").trim().toLowerCase().replace(/^@/, "");
    return configurado || (emailLogin.split("@")[1] ?? "").toLowerCase();
}

/**
 * Sessão 34b (desenho 5.4): cada pessoa conecta a própria conta Google, a do mesmo e-mail de login.
 * Sem permissão no catálogo: é de todo logado.
 */
export default class GerirGoogle {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    /** Não chama o Google. */
    async situacao(usuario: { codigo: string }) {
        const disponivel = googleDisponivel(this.factory);
        const conta = await this.factory.criarGoogleContaRepository().buscar(usuario.codigo);
        return {
            disponivel,
            conectado: !!conta,
            email: conta?.email ?? null,
            precisaReconectar: !!conta?.precisaReconectar,
        };
    }

    async conectar(usuario: { codigo: string }): Promise<{ url: string }> {
        if (!googleDisponivel(this.factory)) throw new ErroConflito(MENSAGENS_DE_ERRO.GOOGLE.INDISPONIVEL, "GOOGLE_INDISPONIVEL");
        const pessoa = await this.factory.criarUsuarioRepository().buscarPorCodigo(usuario.codigo);
        if (!pessoa) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);
        const estado = randomBytes(32).toString("base64url");
        await this.factory.criarGoogleContaRepository().criarEstado(estado, pessoa.codigo);
        return { url: this.factory.criarGoogleAgenda().urlConsentimento(estado, pessoa.email) };
    }

    /**
     * Volta do consentimento (rota pública: quem chama é o navegador, vindo do Google). Sempre devolve o
     * endereço da tela, nunca lança. Ordem: cancelado; estado; troca; domínio; mesma conta do login; permissão.
     */
    async retorno(query: { code?: unknown; state?: unknown; error?: unknown }): Promise<string> {
        try {
            return destinoDoRetorno(await this.conferirRetorno(query));
        } catch {
            return destinoDoRetorno("falhou");
        }
    }

    async desconectar(usuario: { codigo: string }): Promise<void> {
        const revogar = await removerContaGoogle(this.factory, usuario.codigo);
        await revogar();
    }

    private async conferirRetorno(query: { code?: unknown; state?: unknown; error?: unknown }): Promise<MotivoRetorno> {
        const estado = typeof query.state === "string" && query.state.length <= TAMANHO_MAXIMO_ESTADO ? query.state : "";
        const contas = this.factory.criarGoogleContaRepository();
        // O estado é gasto mesmo no cancelamento: um endereço de retorno não serve duas vezes.
        const usuarioCodigo = estado ? await contas.consumirEstado(estado) : null;
        if (query.error !== undefined) return "cancelado";
        if (!usuarioCodigo) return "expirado";
        const pessoa = await this.factory.criarUsuarioRepository().buscarPorCodigo(usuarioCodigo);
        if (!pessoa || !pessoa.naEj) return "expirado";

        const chave = chaveDosTokens();
        const google = this.factory.criarGoogleAgenda();
        if (!google.disponivel || !chave || typeof query.code !== "string" || !query.code) return "falhou";

        let recebido: Awaited<ReturnType<GoogleAgendaInterface["trocarCodigo"]>>;
        try {
            recebido = await google.trocarCodigo(query.code);
        } catch {
            return "falhou";
        }
        // Revogar derruba a autorização inteira da conta Google no ERP: só para conta de fora da empresa,
        // que não pode ter conexão gravada. Em `outra_conta` e `sem_permissao` a chave só é descartada.
        const revogarRecebida = async (motivo: MotivoRetorno): Promise<MotivoRetorno> => {
            if (recebido.refreshToken) await google.revogar(recebido.refreshToken).catch(() => undefined);
            return motivo;
        };

        const email = String(recebido.email ?? "")
            .trim()
            .toLowerCase();
        const dominio = dominioAceito(pessoa.email);
        // O domínio do Workspace (`hd`) tem de bater, não só o fim do e-mail: conta comum não tem `hd`.
        if (
            !recebido.emailVerificado ||
            !dominio ||
            String(recebido.dominio ?? "").toLowerCase() !== dominio ||
            !email.endsWith(`@${dominio}`)
        ) {
            return revogarRecebida("fora_do_dominio");
        }
        // Não afrouxar: é o que impede ligar a conta Google de outra pessoa ao estado de quem pediu (desenho 5.10, 9).
        if (email !== pessoa.email.trim().toLowerCase()) return "outra_conta";
        if (!recebido.refreshToken || !(recebido.escopos ?? []).includes(ESCOPO_AGENDA)) return "sem_permissao";

        // A chave anterior (reconexão) não é revogada: no Google, revogar derruba a autorização inteira,
        // inclusive a chave nova que acabou de chegar.
        await contas.salvar({ usuarioCodigo: pessoa.codigo, email, refreshToken: cifrar(recebido.refreshToken, chave) });
        esquecerAcesso(pessoa.codigo);
        return "ok";
    }
}
