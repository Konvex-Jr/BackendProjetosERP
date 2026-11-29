import StatusTarefa from "../enum/StatusTarefa";

const DIA = 24 * 60 * 60 * 1000;

/** Forma mínima da tarefa para a contagem (sessão 32b): sem dificuldade, sem teto, sem horas. */
export interface TarefaParaContagem {
    codigo: string;
    dataInicio: Date;
    dataFim: Date;
    status: StatusTarefa;
    projetoAtivo: boolean;
    responsaveis: string[];
}

export interface ContagemPessoa {
    codigoUsuario: string;
    /** Responsável, não concluída nem em análise, projeto ativo, intervalo início–prazo cruza o período. */
    abertas: number;
    /** Das abertas, as com prazo dentro do período. */
    vencem: number;
    /** Não concluídas nem em análise, projeto ativo, prazo antes de hoje (independe do período). */
    atrasadas: number;
    /** Em análise (entregue, esperando o aceite; independe do período). */
    emAnalise: number;
    /** Projetos ativos (não gerais) em cuja equipe atual a pessoa está. */
    projetos: number;
}

/**
 * O dia (meia-noite UTC) de uma data. No sistema, data sem hora já é meia-noite UTC do dia de São Paulo;
 * isto só descarta uma hora que tenha sobrado (ex.: meio-dia local vindo da tela), para nunca perder um dia na conta.
 */
export function noDia(data: Date): Date {
    return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()));
}

/** Segunda-feira da semana do dia (todas as datas são meia-noite UTC do dia de São Paulo). */
export function segundaDaSemana(dia: Date): Date {
    const d = noDia(dia);
    const deslocamento = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - deslocamento * DIA);
}

/** Em que grupos a tarefa entra para a pessoa no período `[de, ate]` (dias, inclusive). */
export function tarefasDaContagem(t: TarefaParaContagem, codigoUsuario: string, de: Date, ate: Date, hoje: Date) {
    const nada = { aberta: false, vence: false, atrasada: false, emAnalise: false };
    if (!t.responsaveis.includes(codigoUsuario) || !t.projetoAtivo || t.status === StatusTarefa.CONCLUIDA) return nada;
    if (t.status === StatusTarefa.ANALISE) return { ...nada, emAnalise: true };
    const inicio = noDia(t.dataInicio).getTime();
    const fim = noDia(t.dataFim).getTime();
    const deMs = noDia(de).getTime();
    const ateMs = noDia(ate).getTime();
    const aberta = inicio <= ateMs && fim >= deMs;
    return { aberta, vence: aberta && fim >= deMs && fim <= ateMs, atrasada: fim < noDia(hoje).getTime(), emAnalise: false };
}

/** Contagens de cada pessoa no período (spec 32b, seção 7.2). `projetosPorPessoa` já vem contado. */
export function contarOcupacao(
    tarefas: TarefaParaContagem[],
    projetosPorPessoa: Map<string, number>,
    codigosUsuarios: string[],
    de: Date,
    ate: Date,
    hoje: Date,
): ContagemPessoa[] {
    return codigosUsuarios.map((codigoUsuario) => {
        const c: ContagemPessoa = {
            codigoUsuario,
            abertas: 0,
            vencem: 0,
            atrasadas: 0,
            emAnalise: 0,
            projetos: projetosPorPessoa.get(codigoUsuario) ?? 0,
        };
        for (const t of tarefas) {
            const g = tarefasDaContagem(t, codigoUsuario, de, ate, hoje);
            if (g.aberta) c.abertas++;
            if (g.vence) c.vencem++;
            if (g.atrasada) c.atrasadas++;
            if (g.emAnalise) c.emAnalise++;
        }
        return c;
    });
}
