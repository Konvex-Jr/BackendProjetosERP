import { EventoTarefa, NovoEvento } from "../entity/EventoTarefa";

/** Histórico das tarefas (sessão 32b). Não aplica permissão: quem lê já conferiu que vê a tarefa. */
export default interface TarefaEventoRepositoryInterface {
    /** Grava os eventos com a cópia do projeto e do título da tarefa. Lista vazia não faz nada. */
    registrar(
        tarefa: { codigo: string; codigoProjeto: string; titulo: string },
        codigoAutor: string | null,
        eventos: NovoEvento[],
    ): Promise<void>;
    /** Eventos da tarefa, do mais antigo ao mais novo. */
    listarPorTarefa(codigoTarefa: string): Promise<EventoTarefa[]>;
    /** Eventos dos tipos informados com `em` entre `de` e `ate` (sessão 35a, Resumo). O dia de São Paulo fica com quem lê. */
    listarNoIntervalo(de: Date, ate: Date, tipos: string[]): Promise<{ tipo: string; codigoProjeto: string; em: Date }[]>;
}
