import AjudaRepositoryInterface from "../../../domain/interfaces/AjudaRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

export default class AjudaRepositoryDatabase implements AjudaRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async listarVistas(usuario: string): Promise<string[]> {
        const linhas = await this.conexao.consultar('SELECT chave FROM ajuda_vistas WHERE usuario_codigo = $1 ORDER BY chave COLLATE "C"', [
            usuario,
        ]);
        return linhas.map((l: any) => l.chave);
    }

    async marcarVista(usuario: string, chave: string): Promise<void> {
        await this.conexao.consultar("INSERT INTO ajuda_vistas (usuario_codigo, chave) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
            usuario,
            chave,
        ]);
    }

    async limparVistas(usuario: string): Promise<void> {
        await this.conexao.consultar("DELETE FROM ajuda_vistas WHERE usuario_codigo = $1", [usuario]);
    }
}
