import { EventoTarefa, NovoEvento, TipoEventoTarefa } from "../../../domain/entity/EventoTarefa";
import TarefaEventoRepositoryInterface from "../../../domain/interfaces/TarefaEventoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Histórico das tarefas no PostgreSQL (tabela `tarefa_eventos`, migração 033). */
export default class TarefaEventoRepositoryDatabase implements TarefaEventoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async registrar(tarefa: { codigo: string; codigoProjeto: string; titulo: string }, codigoAutor: string | null, eventos: NovoEvento[]) {
        // clock_timestamp() + ordem: eventos da mesma gravação ficam na ordem em que foram gerados.
        for (const [i, e] of eventos.entries()) {
            await this.conexao.consultar(
                `INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo, autor_codigo, em, dados)
                 VALUES ($1, $2, $3, $4, $5, clock_timestamp() + ($6 || ' microseconds')::interval, $7)`,
                [tarefa.codigo, tarefa.codigoProjeto, tarefa.titulo, e.tipo, codigoAutor, String(i), JSON.stringify(e.dados)],
            );
        }
    }

    async listarNoIntervalo(de: Date, ate: Date, tipos: string[]) {
        const linhas = await this.conexao.consultar(
            "SELECT tipo, projeto_codigo, em FROM tarefa_eventos WHERE tipo = ANY($1) AND em BETWEEN $2 AND $3",
            [tipos, de, ate],
        );
        return linhas.map((l: any) => ({ tipo: l.tipo as string, codigoProjeto: l.projeto_codigo as string, em: new Date(l.em) }));
    }

    async listarPorTarefa(codigoTarefa: string): Promise<EventoTarefa[]> {
        const linhas = await this.conexao.consultar(
            `SELECT codigo, tarefa_codigo, projeto_codigo, titulo, tipo, autor_codigo, em, dados
             FROM tarefa_eventos WHERE tarefa_codigo = $1 ORDER BY em, codigo`,
            [codigoTarefa],
        );
        return linhas.map((l: any) => ({
            codigo: l.codigo,
            codigoTarefa: l.tarefa_codigo,
            codigoProjeto: l.projeto_codigo,
            titulo: l.titulo,
            tipo: l.tipo as TipoEventoTarefa,
            codigoAutor: l.autor_codigo,
            em: l.em,
            dados: l.dados ?? {},
        }));
    }
}
