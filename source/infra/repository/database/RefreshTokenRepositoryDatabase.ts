import RefreshTokenRepositoryInterface, { RegistroRefreshToken } from "../../../domain/interfaces/RefreshTokenRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/**
 * Refresh tokens no PostgreSQL. Nada é apagado, só marcado como revogado: RenovarSessao precisa
 * reconhecer um token já usado para perceber que ele pode ter vazado.
 */
export default class RefreshTokenRepositoryDatabase implements RefreshTokenRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async criar(r: RegistroRefreshToken): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO refresh_tokens (codigo, usuario_codigo, token_hash, expira_em, revogado_em, lembrar, girado, sessao)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [r.codigo, r.codigoUsuario, r.tokenHash, r.expiraEm, r.revogadoEm, r.lembrar, r.girado, r.sessao ?? null],
        );
    }

    async buscarPorHash(tokenHash: string): Promise<RegistroRefreshToken | null> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo, usuario_codigo, token_hash, expira_em, revogado_em, lembrar, girado, sessao FROM refresh_tokens WHERE token_hash = $1",
            [tokenHash],
        );
        if (!linhas.length) return null;
        const l = linhas[0];
        return {
            codigo: l.codigo,
            codigoUsuario: l.usuario_codigo,
            tokenHash: l.token_hash,
            expiraEm: l.expira_em,
            revogadoEm: l.revogado_em,
            lembrar: l.lembrar,
            girado: l.girado,
            sessao: l.sessao ?? null,
        };
    }

    async revogar(codigo: string): Promise<boolean> {
        const linhas = await this.conexao.consultar(
            "UPDATE refresh_tokens SET revogado_em = now() WHERE codigo = $1 AND revogado_em IS NULL RETURNING codigo",
            [codigo],
        );
        return linhas.length > 0;
    }

    async girar(codigo: string): Promise<boolean> {
        const linhas = await this.conexao.consultar(
            "UPDATE refresh_tokens SET revogado_em = now(), girado = TRUE WHERE codigo = $1 AND revogado_em IS NULL RETURNING codigo",
            [codigo],
        );
        return linhas.length > 0;
    }

    async revogarTodosDoUsuario(codigoUsuario: string): Promise<void> {
        await this.conexao.consultar("UPDATE refresh_tokens SET revogado_em = now() WHERE usuario_codigo = $1 AND revogado_em IS NULL", [
            codigoUsuario,
        ]);
    }

    async revogarSessao(sessao: string): Promise<void> {
        await this.conexao.consultar("UPDATE refresh_tokens SET revogado_em = now() WHERE sessao = $1 AND revogado_em IS NULL", [sessao]);
    }

    async sessaoEncerrada(sessao: string): Promise<boolean> {
        const linhas = await this.conexao.consultar(
            "SELECT 1 FROM refresh_tokens WHERE sessao = $1 AND revogado_em IS NOT NULL AND NOT girado LIMIT 1",
            [sessao],
        );
        return linhas.length > 0;
    }
}
