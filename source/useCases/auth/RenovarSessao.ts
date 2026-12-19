import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroNaoAutorizado } from "../../shared/erros/ErroNaoAutorizado";
import { emitirSessao, encerrarTodasAsSessoes, hashToken, Sessao } from "./emitirSessao";

/**
 * Troca um refresh token válido por uma sessão nova. O token usado é revogado (rotação).
 * Se um token já girado for reapresentado, todas as sessões da pessoa são encerradas,
 * porque isso indica que o token pode ter vazado.
 */
export default class RenovarSessao {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(refreshToken: string): Promise<Sessao> {
        if (!refreshToken || typeof refreshToken !== "string") {
            throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        }
        const tokens = this.factory.criarRefreshTokenRepository();
        const registro = await tokens.buscarPorHash(hashToken(refreshToken));
        // O lembrete do "Manter conectado" só vale em POST /auth/retomar (cookie), nunca no corpo.
        if (!registro || registro.lembrar) throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");

        if (registro.revogadoEm) {
            // Só o girado indica vazamento; revogado por logout, troca de senha ou inativação é só 401.
            if (registro.girado) await encerrarTodasAsSessoes(this.factory, registro.codigoUsuario);
            throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        }
        if (registro.expiraEm.getTime() <= Date.now()) {
            await tokens.revogar(registro.codigo);
            throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        }

        // Gira o token e grava o novo com a pessoa travada: encerrar todas as sessões (troca de senha, link, inativação)
        // espera e pega o token novo. Sem a trava, ele nascia logo depois da revogação e a sessão seguia viva.
        const resultado = await this.factory.emTransacao(async (f) => {
            const usuarios = f.criarUsuarioRepository();
            await usuarios.travar(registro.codigoUsuario);
            // Revoga antes de conferir a pessoa: o token usado não vale de novo em nenhum caso.
            // Duas chamadas simultâneas com o mesmo token: só a primeira marca; a outra é reapresentação.
            if (!(await f.criarRefreshTokenRepository().girar(registro.codigo))) return "reapresentado" as const;
            const usuario = await usuarios.buscarPorCodigo(registro.codigoUsuario);
            if (!usuario || !usuario.ativo) return "sem-acesso" as const;
            // Mesma sessão: sair depois encerra também os tokens de acesso emitidos antes desta renovação.
            return emitirSessao(f, usuario, registro.sessao ?? undefined);
        });
        if (resultado === "reapresentado") {
            const atual = await tokens.buscarPorHash(registro.tokenHash);
            if (atual?.girado) await encerrarTodasAsSessoes(this.factory, registro.codigoUsuario);
            throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        }
        if (resultado === "sem-acesso") throw new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        return resultado;
    }
}
