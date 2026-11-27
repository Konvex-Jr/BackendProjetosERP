/** Colunas do kanban de tarefas. Concluir exige data de conclusão (validado na entidade Tarefa). */
enum StatusTarefa {
    PENDENTE = "pendente",
    ANDAMENTO = "andamento",
    /** Pedido de revisão (sessão 32a): concluída por quem não aprova, esperando o aceite. */
    ANALISE = "analise",
    CONCLUIDA = "concluida",
}

export default StatusTarefa;
