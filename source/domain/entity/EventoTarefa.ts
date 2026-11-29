/** Tipos de evento do histórico da tarefa (sessão 32b; mesma lista do CHECK da migração 033). */
export type TipoEventoTarefa =
    | "criada"
    | "movida"
    | "enviada_analise"
    | "aprovada"
    | "devolvida"
    | "concluida"
    | "reaberta"
    | "prazo"
    | "responsaveis"
    | "conclusao_corrigida"
    | "titulo"
    | "descricao"
    | "checklist"
    | "comentario"
    | "excluida"
    | "restaurada";

export interface NovoEvento {
    tipo: TipoEventoTarefa;
    dados: Record<string, unknown>;
}

/** Evento gravado. Sobrevive à tarefa (`codigoTarefa` nulo) e ao projeto, com cópia do projeto e do título. */
export interface EventoTarefa extends NovoEvento {
    codigo: string;
    codigoTarefa: string | null;
    codigoProjeto: string;
    titulo: string;
    codigoAutor: string | null;
    em: Date;
}
