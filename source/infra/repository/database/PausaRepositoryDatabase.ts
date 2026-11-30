import PausaKonvex from "../../../domain/entity/PausaKonvex";
import PausaRepositoryInterface from "../../../domain/interfaces/PausaRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";
import { dataParaSql } from "../../database/conversoes";

export default class PausaRepositoryDatabase implements PausaRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async listar(): Promise<PausaKonvex[]> {
        const linhas = await this.conexao.consultar("SELECT codigo, nome, tipo, inicio, fim FROM pausas_konvex ORDER BY inicio, nome");
        return linhas.map((l: any) => new PausaKonvex(l.nome, l.tipo, l.inicio, l.fim, l.codigo));
    }

    async substituir(pausas: PausaKonvex[]): Promise<void> {
        await this.conexao.transacao(async (conexao) => {
            await conexao.consultar("DELETE FROM pausas_konvex");
            for (const p of pausas) {
                await conexao.consultar("INSERT INTO pausas_konvex (codigo, nome, tipo, inicio, fim) VALUES ($1, $2, $3, $4, $5)", [
                    p.codigo,
                    p.nome,
                    p.tipo,
                    dataParaSql(p.inicio),
                    dataParaSql(p.fim),
                ]);
            }
        });
    }
}
