import GoogleContaRepositoryInterface, { GoogleConta } from "../../../domain/interfaces/GoogleContaRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

const COLUNAS = "usuario_codigo, email, refresh_token, conectado_em, precisa_reconectar";

function paraConta(l: any): GoogleConta {
    return {
        usuarioCodigo: l.usuario_codigo,
        email: l.email,
        refreshToken: l.refresh_token,
        conectadoEm: l.conectado_em,
        precisaReconectar: l.precisa_reconectar,
    };
}

export default class GoogleContaRepositoryDatabase implements GoogleContaRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async buscar(usuarioCodigo: string): Promise<GoogleConta | null> {
        const linhas = await this.conexao.consultar(`SELECT ${COLUNAS} FROM google_contas WHERE usuario_codigo = $1`, [usuarioCodigo]);
        return linhas[0] ? paraConta(linhas[0]) : null;
    }

    async salvar(conta: Omit<GoogleConta, "conectadoEm" | "precisaReconectar">): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO google_contas (usuario_codigo, email, refresh_token) VALUES ($1, $2, $3)
             ON CONFLICT (usuario_codigo) DO UPDATE
                SET email = EXCLUDED.email, refresh_token = EXCLUDED.refresh_token,
                    conectado_em = now(), precisa_reconectar = false`,
            [conta.usuarioCodigo, conta.email, conta.refreshToken],
        );
    }

    async marcarReconectar(usuarioCodigo: string): Promise<void> {
        await this.conexao.consultar("UPDATE google_contas SET precisa_reconectar = true WHERE usuario_codigo = $1", [usuarioCodigo]);
    }

    async apagar(usuarioCodigo: string): Promise<GoogleConta | null> {
        const linhas = await this.conexao.consultar(`DELETE FROM google_contas WHERE usuario_codigo = $1 RETURNING ${COLUNAS}`, [
            usuarioCodigo,
        ]);
        return linhas[0] ? paraConta(linhas[0]) : null;
    }

    async criarEstado(estado: string, usuarioCodigo: string): Promise<void> {
        await this.conexao.consultar("DELETE FROM google_estados WHERE criado_em <= now() - interval '10 minutes'");
        await this.conexao.consultar("INSERT INTO google_estados (estado, usuario_codigo) VALUES ($1, $2)", [estado, usuarioCodigo]);
    }

    /** Atômico: o DELETE ... RETURNING deixa só uma de duas chamadas simultâneas levar o estado. O relógio é o do banco. */
    async consumirEstado(estado: string): Promise<string | null> {
        const linhas = await this.conexao.consultar(
            `DELETE FROM google_estados WHERE estado = $1
             RETURNING usuario_codigo, criado_em > now() - interval '10 minutes' AS valido`,
            [estado],
        );
        return linhas[0]?.valido ? linhas[0].usuario_codigo : null;
    }
}
