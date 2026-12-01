import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import Projeto from "./Projeto";
import Usuario from "./Usuario";
import ItemChecklistTarefa from "./ItemChecklistTarefa";
import StatusTarefa from "../enum/StatusTarefa";
import ColunaProjeto from "./ColunaProjeto";
import { statusDoPapel, PapelColuna } from "../enum/ColunaProjeto";

/** Campos do cronograma (sessão 33a). Ausente = nulo. */
export interface DadosCronograma {
    codigoFase?: string | null;
    prontoQuando?: string | null;
    horasEstimadas?: number | null;
    /** Códigos dos requisitos do projeto que a tarefa atende (sessão 33b). Ausente = nenhum. */
    requisitos?: string[];
}

export const MAX_PRONTO_QUANDO = 300;
export const MAX_HORAS_ESTIMADAS = 9999.9;

/**
 * Tarefa de projeto (toda tarefa tem projeto desde a sessão 23b). Como as outras entidades,
 * é imutável e se valida no construtor; mudar algo gera uma cópia (comStatus, comDependencias...).
 * Quem pode ver e alterar fica em shared/seguranca/regrasTarefa.ts.
 */
export default class Tarefa {
    readonly codigo: string;
    readonly projeto: Projeto;
    readonly titulo: string;
    readonly dataInicio: Date;
    readonly dataFim: Date;
    readonly status: StatusTarefa;
    readonly descricao: string | null;
    readonly dataConclusao: Date | null;
    /**
     * Códigos das predecessoras (sessão 33a: várias). Mesmo projeto e sem ciclo são conferidos no caso de uso,
     * só quando a lista muda. Na leitura, predecessora na lixeira fica de fora (o vínculo continua no banco).
     */
    readonly dependeDe: string[];
    readonly responsaveis: Usuario[];
    readonly checklist: ItemChecklistTarefa[];
    /** Quem concluiu (sessão 8b). Nulo se não concluída ou concluída antes do registro existir. */
    readonly concluidaPor: Usuario | null;
    /** Quem criou (sessão 8c). Nulo nas tarefas criadas antes. */
    readonly criadaPor: Usuario | null;
    /** Coluna do kanban do projeto (sessão 21). O status vem do papel dela. */
    readonly coluna: ColunaProjeto;
    /** Fase do cronograma (sessão 33a). Nula = "Sem fase". */
    readonly codigoFase: string | null;
    /** Critério de pronto (sessão 33a), até 300 caracteres. */
    readonly prontoQuando: string | null;
    /** Horas estimadas (sessão 33a), só para o cronograma: > 0, até 9999,9, uma casa. */
    readonly horasEstimadas: number | null;
    /** Requisitos do projeto ligados à tarefa (sessão 33b), sem repetição. Mesmo projeto: conferido no caso de uso e no banco. */
    readonly requisitos: string[];

    constructor(
        projeto: Projeto,
        titulo: string,
        dataInicio: Date,
        dataFim: Date,
        status: StatusTarefa = StatusTarefa.PENDENTE,
        descricao: string | null = null,
        dataConclusao: Date | null = null,
        dependeDe: string[] = [],
        responsaveis: Usuario[] = [],
        checklist: ItemChecklistTarefa[] = [],
        codigo?: string,
        concluidaPor: Usuario | null = null,
        criadaPor: Usuario | null = null,
        coluna: ColunaProjeto | null = null,
        cronograma: DadosCronograma = {},
    ) {
        if (!projeto) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.PROJETO_OBRIGATORIO, "PROJETO_OBRIGATORIO");
        }
        // Sem coluna, o status escolhe a coluna: um status inválido não pode virar "andamento" em silêncio.
        if (coluna === null && !Object.values(StatusTarefa).includes(status)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.STATUS_INVALIDO, "STATUS_TAREFA_INVALIDO");
        }
        // A coluna manda e o status é o do papel dela (o status passado só escolhe a coluna).
        const colunaFinal = coluna ?? projeto.colunaParaStatus(status);
        status = statusDoPapel(colunaFinal.papel);

        this.codigo = codigo ?? uuid();
        this.projeto = projeto;
        this.titulo = titulo;
        this.dataInicio = dataInicio;
        this.dataFim = dataFim;
        this.status = status;
        this.descricao = descricao;
        this.dataConclusao = dataConclusao;
        this.dependeDe = [...new Set(dependeDe ?? [])];
        this.responsaveis = responsaveis;
        this.checklist = checklist;
        // Reabrir a tarefa apaga quem concluiu.
        this.concluidaPor = status === StatusTarefa.CONCLUIDA ? concluidaPor : null;
        this.criadaPor = criadaPor;
        this.coluna = colunaFinal;
        this.codigoFase = cronograma.codigoFase ?? null;
        const pronto = cronograma.prontoQuando == null ? "" : String(cronograma.prontoQuando).trim();
        this.prontoQuando = pronto || null;
        this.horasEstimadas = cronograma.horasEstimadas ?? null;
        this.requisitos = [...new Set(cronograma.requisitos ?? [])];

        this.validar();
    }

    /** Cópia com outro status/conclusão, mantendo o resto. */
    comStatus(status: StatusTarefa, dataConclusao: Date | null, concluidaPor: Usuario | null): Tarefa {
        // Status inválido segue sem coluna: o construtor recusa com STATUS_TAREFA_INVALIDO.
        const statusValido = Object.values(StatusTarefa).includes(status);
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            status,
            this.descricao,
            dataConclusao,
            this.dependeDe,
            this.responsaveis,
            this.checklist,
            this.codigo,
            concluidaPor,
            this.criadaPor,
            // Mantém a coluna se ela já serve ao novo status; senão, a que corresponde a ele.
            statusValido ? this.projeto.colunaParaStatus(status, this.coluna) : null,
            this.cronograma,
        );
    }

    /**
     * Cópia na coluna dada (só tarefa de projeto): o status vem do papel dela. Entrar na concluída
     * registra data e autor; já estar concluída mantém os dois; sair apaga os dois.
     */
    naColuna(coluna: ColunaProjeto, hoje: Date, quem: Usuario | null): Tarefa {
        const concluida = coluna.papel === PapelColuna.CONCLUIDA;
        const jaConcluida = this.status === StatusTarefa.CONCLUIDA;
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            statusDoPapel(coluna.papel),
            this.descricao,
            concluida ? (jaConcluida ? this.dataConclusao : hoje) : null,
            this.dependeDe,
            this.responsaveis,
            this.checklist,
            this.codigo,
            concluida ? (jaConcluida ? this.concluidaPor : quem) : null,
            this.criadaPor,
            coluna,
            this.cronograma,
        );
    }

    /**
     * Cópia com a data de conclusão corrigida (só tarefa concluída): não pode ser futura nem anterior ao início.
     * Quem concluiu continua o mesmo. Conferido só aqui, nunca ao ler do banco.
     */
    comDataConclusao(data: Date, hoje: Date): Tarefa {
        if (this.status !== StatusTarefa.CONCLUIDA)
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.TAREFA_NAO_CONCLUIDA, "TAREFA_NAO_CONCLUIDA");
        if (data.getTime() > hoje.getTime())
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DATA_CONCLUSAO_FUTURA, "DATA_CONCLUSAO_FUTURA");
        if (data.getTime() < this.dataInicio.getTime())
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DATA_CONCLUSAO_ANTES_DO_INICIO, "DATA_CONCLUSAO_ANTES_DO_INICIO");
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            this.status,
            this.descricao,
            data,
            this.dependeDe,
            this.responsaveis,
            this.checklist,
            this.codigo,
            this.concluidaPor,
            this.criadaPor,
            this.coluna,
            this.cronograma,
        );
    }

    /** Conclusão e status andam juntos. Conferido ao criar e editar, nunca ao ler do banco. */
    exigirConclusaoCoerente(): void {
        if (this.status === StatusTarefa.CONCLUIDA && this.dataConclusao === null) {
            throw new ErroValidacao("Tarefa concluída deve ter data de conclusão.", "DATA_CONCLUSAO_OBRIGATORIA");
        }

        if (this.status !== StatusTarefa.CONCLUIDA && this.dataConclusao !== null) {
            throw new ErroValidacao("Somente tarefas concluídas podem ter data de conclusão.", "DATA_CONCLUSAO_INCOMPATIVEL");
        }
    }

    /** Cópia com outro checklist, mantendo o resto. */
    comChecklist(checklist: ItemChecklistTarefa[]): Tarefa {
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            this.status,
            this.descricao,
            this.dataConclusao,
            this.dependeDe,
            this.responsaveis,
            checklist,
            this.codigo,
            this.concluidaPor,
            this.criadaPor,
            this.coluna,
            this.cronograma,
        );
    }

    /** Cópia com outras predecessoras (lista de códigos; vazia = nenhuma). */
    comDependencias(dependeDe: string[]): Tarefa {
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            this.status,
            this.descricao,
            this.dataConclusao,
            dependeDe,
            this.responsaveis,
            this.checklist,
            this.codigo,
            this.concluidaPor,
            this.criadaPor,
            this.coluna,
            this.cronograma,
        );
    }

    /** Cópia com outros campos do cronograma (fase, pronto quando, horas). */
    comCronograma(cronograma: DadosCronograma): Tarefa {
        return new Tarefa(
            this.projeto,
            this.titulo,
            this.dataInicio,
            this.dataFim,
            this.status,
            this.descricao,
            this.dataConclusao,
            this.dependeDe,
            this.responsaveis,
            this.checklist,
            this.codigo,
            this.concluidaPor,
            this.criadaPor,
            this.coluna,
            cronograma,
        );
    }

    /** Fase, pronto quando e horas, para passar adiante numa cópia. */
    get cronograma(): DadosCronograma {
        return {
            codigoFase: this.codigoFase,
            prontoQuando: this.prontoQuando,
            horasEstimadas: this.horasEstimadas,
            requisitos: this.requisitos,
        };
    }

    toJSON() {
        // As colunas já vêm em `coluna`; não repetir a lista inteira dentro de `projeto`.
        const projeto: Record<string, unknown> = { ...this.projeto.toJSON() };
        delete projeto.colunas;
        return { ...this, projeto, coluna: this.coluna.toJSON() };
    }

    /** Atrasada = não concluída e com prazo anterior a "hoje". */
    estaAtrasada(hoje: Date): boolean {
        return this.status !== StatusTarefa.CONCLUIDA && this.dataFim.getTime() < hoje.getTime();
    }

    private validar(): void {
        if (!this.titulo.trim()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.TITULO_OBRIGATORIO, "TITULO_TAREFA_OBRIGATORIO");
        }

        if (!Object.values(StatusTarefa).includes(this.status)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.STATUS_INVALIDO, "STATUS_TAREFA_INVALIDO");
        }

        if (Number.isNaN(this.dataInicio.getTime()) || Number.isNaN(this.dataFim.getTime())) {
            throw new ErroValidacao("As datas da tarefa devem ser válidas.", "DATA_TAREFA_INVALIDA");
        }

        if (this.dataFim.getTime() < this.dataInicio.getTime()) {
            throw new ErroValidacao("O prazo não pode ser anterior à data de início da tarefa.", "PERIODO_TAREFA_INVALIDO");
        }

        if (this.dependeDe.includes(this.codigo)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIA_PROPRIA, "DEPENDENCIA_PROPRIA");
        }

        if (this.prontoQuando !== null && this.prontoQuando.length > MAX_PRONTO_QUANDO) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.PRONTO_QUANDO_LONGO, "PRONTO_QUANDO_LONGO");
        }

        if (this.horasEstimadas !== null && !horasValidas(this.horasEstimadas)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.HORAS_INVALIDAS, "HORAS_INVALIDAS");
        }

        const codigosResponsaveis = this.responsaveis.map((r) => r.codigo);
        if (new Set(codigosResponsaveis).size !== codigosResponsaveis.length) {
            throw new ErroValidacao("A tarefa não pode ter responsáveis duplicados.", "RESPONSAVEL_DUPLICADO_TAREFA");
        }

        // "Responsável na equipe do projeto" não é conferido aqui: a entidade também é montada ao
        // ler do banco, e quem saiu da equipe continua responsável pelas tarefas antigas. A regra
        // vale só ao criar e editar (CriarTarefa e EditarTarefa).
    }
}

/** Horas estimadas: número maior que zero, até 9999,9, com no máximo uma casa decimal. */
function horasValidas(horas: unknown): boolean {
    if (typeof horas !== "number" || !Number.isFinite(horas)) return false;
    if (horas <= 0 || horas > MAX_HORAS_ESTIMADAS) return false;
    return Math.abs(Math.round(horas * 10) - horas * 10) < 1e-9;
}
