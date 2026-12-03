import { v4 as uuid } from "uuid";
import { EventoTarefa, NovoEvento } from "../../../domain/entity/EventoTarefa";
import TarefaEventoRepositoryInterface from "../../../domain/interfaces/TarefaEventoRepositoryInterface";

/** Histórico em memória. `desligarTarefa` imita o `ON DELETE SET NULL` do banco (tarefa apagada de vez). */
export default class TarefaEventoRepositoryMemory implements TarefaEventoRepositoryInterface {
    readonly eventos: EventoTarefa[] = [];
    private sequencia = 0;

    async registrar(tarefa: { codigo: string; codigoProjeto: string; titulo: string }, codigoAutor: string | null, eventos: NovoEvento[]) {
        for (const e of eventos) {
            // Data crescente mesmo no mesmo milissegundo, para a ordem ser a da gravação.
            const em = new Date(Date.now() + this.sequencia++);
            this.eventos.push({
                ...e,
                codigo: uuid(),
                codigoTarefa: tarefa.codigo,
                codigoProjeto: tarefa.codigoProjeto,
                titulo: tarefa.titulo,
                codigoAutor,
                em,
            });
        }
    }

    async listarPorTarefa(codigoTarefa: string): Promise<EventoTarefa[]> {
        return this.eventos.filter((e) => e.codigoTarefa === codigoTarefa).sort((a, b) => a.em.getTime() - b.em.getTime());
    }

    async listarNoIntervalo(de: Date, ate: Date, tipos: string[]) {
        return this.eventos
            .filter((e) => tipos.includes(e.tipo) && e.em.getTime() >= de.getTime() && e.em.getTime() <= ate.getTime())
            .map((e) => ({ tipo: e.tipo, codigoProjeto: e.codigoProjeto, em: e.em }));
    }

    desligarTarefa(codigoTarefa: string): void {
        for (const e of this.eventos) if (e.codigoTarefa === codigoTarefa) e.codigoTarefa = null;
    }
}
