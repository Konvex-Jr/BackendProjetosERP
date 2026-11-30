import RotinaExecucaoRepositoryInterface from "../../../domain/interfaces/RotinaExecucaoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Último dia em que cada rotina diária rodou. `dia` é DATE: grava o dia (UTC) sem deslocar fuso. */
export default class RotinaExecucaoRepositoryDatabase implements RotinaExecucaoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async ultimoDia(nome: string): Promise<Date | null> {
        const linhas = await this.conexao.consultar("SELECT dia FROM rotinas_execucao WHERE nome = $1", [nome]);
        return linhas[0]?.dia ?? null;
    }

    async registrar(nome: string, dia: Date): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO rotinas_execucao (nome, dia) VALUES ($1, $2::date)
             ON CONFLICT (nome) DO UPDATE SET dia = EXCLUDED.dia`,
            [nome, dia.toISOString().slice(0, 10)],
        );
    }
}
