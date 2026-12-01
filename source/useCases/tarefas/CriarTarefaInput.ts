import { EditarTarefaChecklistInput } from "./EditarTarefaInput";
import Usuario from "../../domain/entity/Usuario";
export default interface CriarTarefaInput {
    /** Obrigatório: toda tarefa tem projeto (sem ele, PROJETO_OBRIGATORIO). */
    codigoProjeto?: string | null;
    titulo: string;
    dataInicio: Date;
    dataFim: Date;
    descricao?: string | null;
    codigosResponsaveis?: string[];
    /** Coluna do quadro onde a tarefa nasce (padrão: a de entrada). */
    codigoColuna?: string | null;
    checklist?: EditarTarefaChecklistInput[];
    criadaPor?: Usuario | null;
    /** Predecessoras (sessão 33a): tarefas do mesmo projeto. */
    codigosDependencias?: string[];
    /** Fase do cronograma (sessão 33a); o projeto geral não tem fases. */
    codigoFase?: string | null;
    prontoQuando?: string | null;
    horasEstimadas?: number | null;
    /** Códigos dos requisitos do projeto (sessão 33b). Ausente = nenhum (criar) ou mantém (editar). */
    requisitos?: string[];
}
