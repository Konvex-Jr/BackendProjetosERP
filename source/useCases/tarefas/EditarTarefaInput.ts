import { RegrasTarefa } from "../../shared/seguranca/regrasTarefa";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import Usuario from "../../domain/entity/Usuario";
export default interface EditarTarefaInput {
    codigo: string;
    titulo: string;
    dataInicio: Date;
    dataFim: Date;
    status: StatusTarefa;
    /** Se vier, a coluna vale mais que o `status`. */
    codigoColuna?: string | null;
    descricao?: string | null;
    codigosResponsaveis: string[];
    /** Verdadeiro: ignora `codigosResponsaveis` e mantém os atuais (quem edita sem organizar). */
    manterResponsaveis?: boolean;
    /** Verdadeiro: ignora status e coluna e mantém a situação atual (quem edita sem poder mudar status). */
    manterSituacao?: boolean;
    /** Corrige a data de conclusão. Só vale se a tarefa segue concluída e `manterSituacao` é falso; ausente mantém. */
    dataConclusao?: Date | null;
    /**
     * Sessão 33a: predecessoras (lista inteira). Ausente mantém as atuais. Só as que entram são conferidas
     * (existem, mesmo projeto, sem ciclo).
     */
    codigosDependencias?: string[];
    /** Sessão 33a: ausente mantém; conferida (existe no projeto, não é o geral) só quando muda. */
    codigoFase?: string | null;
    /** Sessão 33a: ausente mantém. */
    prontoQuando?: string | null;
    /** Sessão 33a: ausente mantém. */
    horasEstimadas?: number | null;
    /** Códigos dos requisitos do projeto (sessão 33b). Ausente = nenhum (criar) ou mantém (editar). */
    requisitos?: string[];
    checklist?: EditarTarefaChecklistInput[];
    /** Quem está editando; vira `concluidaPor` se a edição concluir a tarefa. */
    quem?: Usuario | null;
    /**
     * Sessão 32a: regras de quem edita. Com elas, mudar a coluna/situação segue a regra do quadro (concluir sem
     * aprovar vira "Em análise"; aprovar e reabrir só quem aprova), conferida só quando a coluna muda.
     */
    regras?: RegrasTarefa;
}

export interface EditarTarefaChecklistInput {
    codigo?: string;
    texto: string;
    /** Só vale ao criar. Ao editar, o `feito` de item que já existe vem do banco e item novo nasce não feito. */
    feito?: boolean;
    /** Ausente em item que já existe mantém o responsável; null tira. Tem que ser responsável da tarefa. */
    codigoResponsavel?: string | null;
}
