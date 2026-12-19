import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { hashToken, revogarLembrete } from "./emitirSessao";

/**
 * Logout: revoga o refresh token da aba e o lembrete do cookie ("Manter conectado"), quando vierem.
 * Não falha se algum já não valer.
 */
export default class EncerrarSessao {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(refreshToken?: string | null, tokenLembrete?: string | null): Promise<void> {
        await revogarLembrete(this.factory, tokenLembrete);
        if (!refreshToken || typeof refreshToken !== "string") return;
        const tokens = this.factory.criarRefreshTokenRepository();
        const registro = await tokens.buscarPorHash(hashToken(refreshToken));
        if (!registro) return;
        // Com a pessoa travada (como a renovação): revoga o token apresentado e o que ainda vale daquela sessão. Se a
        // saída cruza com uma renovação, o token que chega aqui já foi trocado, e só revogar ele deixava a sessão viva.
        await this.factory.emTransacao(async (f) => {
            await f.criarUsuarioRepository().travar(registro.codigoUsuario);
            const daTransacao = f.criarRefreshTokenRepository();
            await daTransacao.revogar(registro.codigo);
            if (registro.sessao && !registro.lembrar) await daTransacao.revogarSessao(registro.sessao);
        });
    }
}
