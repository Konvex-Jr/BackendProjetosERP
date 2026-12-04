import { LiderancaProjeto } from "../entity/LiderancaProjeto";
import { diaNoFuso } from "../../shared/datas";
import { Permissao } from "../../shared/seguranca/catalogoPermissoes";
import { temPermissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

/**
 * Relatórios da gestão (sessão 35a, spec `2026-12-02-relatorios-35a-design.md`): contribuição, alocação e resumo.
 * Função pura sobre dados já carregados: memória e banco usam a mesma lógica. Datas são dias (meia-noite UTC do
 * dia de São Paulo); fins de participação, período e liderança são exclusivos.
 */

export interface Intervalo {
    de: Date;
    ate: Date;
}

/** `areas` = área do cargo mais alto e as subáreas; com `todas`, não é usada. */
export interface Alcada {
    todas: boolean;
    areas: Set<string>;
}

export interface TarefaRel {
    codigoProjeto: string;
    responsaveis: string[];
    status: string;
    dataFim: Date;
    dataConclusao: Date | null;
    horasEstimadas: number | null;
}

export interface ProjetoRel {
    codigo: string;
    nome: string;
    codigoArea: string | null;
    /** Código da classe do projeto (sessão 31b); filtro de classe da 35b. */
    classe: string | null;
    dataInicio: Date;
    dataFim: Date;
    geral: boolean;
    participacoes: { codigoUsuario: string; dataEntrada: Date; dataSaida: Date | null }[];
}

export interface CapacitacaoRel {
    data: Date;
    instrutor: string;
    presencas: { codigoUsuario: string; presente: boolean | null }[];
}

export interface PeriodoRel {
    codigoUsuario: string;
    codigoArea: string;
    inicio: Date;
    fim: Date | null;
}

export interface PessoaRel {
    codigo: string;
    nome: string;
    foto: string | null;
    naEj: boolean;
}

export interface AreaRel {
    codigo: string;
    nome: string;
    codigoAreaPai: string | null;
    ativa: boolean;
}

export interface DadosRelatorio {
    tarefas: TarefaRel[];
    projetos: ProjetoRel[];
    capacitacoes: CapacitacaoRel[];
    periodos: PeriodoRel[];
    liderancas: LiderancaProjeto[];
    pessoas: PessoaRel[];
    areas: AreaRel[];
    hoje: Date;
}

export interface LinhaContribuicao extends PessoaRel {
    concluidas: number;
    /** Concluídas no período depois do dia do prazo (sessão 35b). */
    comAtraso: number;
    noPrazo: number | null;
    horasEstimadas: number | null;
    projetos: number;
    liderou: number;
    deuCapacitacao: number;
    assistiu: number;
}

export type Medida = "concluidas" | "projetos";

export interface LinhaAlocacao extends PessoaRel {
    meses: (number | null)[];
    total: number;
}

export type AgruparResumo = "area" | "projeto";

/** Linha da tabela do Resumo: uma área ou, desde a 35b, um projeto. */
export interface LinhaResumo {
    codigo: string | null;
    nome: string;
    concluidas: number;
    noPrazo: number | null;
    atrasadas: number;
}

export interface Resumo {
    totais: { criadas: number; concluidas: number; atrasadasAgora: number; enviadasAnalise: number; aprovadas: number; devolvidas: number };
    linhas: LinhaResumo[];
}

export interface EventoRel {
    tipo: string;
    codigoProjeto: string;
    em: Date;
}

const dia = (data: Date) => new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()));
const dentro = (data: Date, i: Intervalo) => data.getTime() >= i.de.getTime() && data.getTime() <= i.ate.getTime();
/** Fim exclusivo: quem saiu no dia `de` não esteve no intervalo. */
const cruza = (inicio: Date, fim: Date | null, i: Intervalo) =>
    dia(inicio).getTime() <= i.ate.getTime() && (fim === null || dia(fim).getTime() > i.de.getTime());
const porcentagem = (parte: number, total: number) => (total === 0 ? null : Math.round((parte * 100) / total));
const concluidaEm = (t: TarefaRel, i: Intervalo) => t.dataConclusao !== null && dentro(dia(t.dataConclusao), i);
const noPrazo = (t: TarefaRel) => t.dataConclusao !== null && dia(t.dataConclusao).getTime() <= dia(t.dataFim).getTime();
const atrasadaHoje = (t: TarefaRel, hoje: Date) =>
    t.status !== "concluida" && t.status !== "analise" && dia(t.dataFim).getTime() < hoje.getTime();

/** Alçada de quem consulta; `null` = sem nenhuma das duas permissões de relatórios. */
export function alcadaDe(usuario: UsuarioAutenticado, areas: AreaRel[]): Alcada | null {
    if (temPermissao(usuario, Permissao.RELATORIOS_VER_TODOS)) return { todas: true, areas: new Set() };
    if (!temPermissao(usuario, Permissao.RELATORIOS_VER_DA_AREA)) return null;
    const raiz = usuario.cargo?.codigoArea;
    const alcada = new Set<string>();
    if (!raiz) return { todas: false, areas: alcada };
    const fila = [raiz];
    while (fila.length) {
        const atual = fila.shift()!;
        if (alcada.has(atual)) continue;
        alcada.add(atual);
        for (const a of areas) if (a.codigoAreaPai === atual) fila.push(a.codigo);
    }
    return { todas: false, areas: alcada };
}

/** Projetos que contam para a alçada (com `todas`, todos) e, com `classe`, só os dessa classe (sessão 35b). */
function projetosDaAlcada(d: DadosRelatorio, alcada: Alcada, classe: string | null = null): Map<string, ProjetoRel> {
    return new Map(
        d.projetos
            .filter((p) => alcada.todas || (p.codigoArea !== null && alcada.areas.has(p.codigoArea)))
            .filter((p) => classe === null || p.classe === classe)
            .map((p) => [p.codigo, p]),
    );
}

function teveNaAlcada(d: DadosRelatorio, alcada: Alcada, i: Intervalo): Set<string> {
    return new Set(
        d.periodos.filter((p) => (alcada.todas || alcada.areas.has(p.codigoArea)) && cruza(p.inicio, p.fim, i)).map((p) => p.codigoUsuario),
    );
}

function contarPessoa(d: DadosRelatorio, projetos: Map<string, ProjetoRel>, codigo: string, i: Intervalo) {
    const concluidas = d.tarefas.filter((t) => projetos.has(t.codigoProjeto) && t.responsaveis.includes(codigo) && concluidaEm(t, i));
    const comHoras = concluidas.filter((t) => t.horasEstimadas !== null);
    const naoGerais = [...projetos.values()].filter((p) => !p.geral);
    return {
        concluidas: concluidas.length,
        comAtraso: concluidas.filter((t) => !noPrazo(t)).length,
        noPrazo: porcentagem(concluidas.filter(noPrazo).length, concluidas.length),
        horasEstimadas: comHoras.length ? comHoras.reduce((s, t) => s + (t.horasEstimadas ?? 0), 0) : null,
        projetos: naoGerais.filter((p) => p.participacoes.some((m) => m.codigoUsuario === codigo && cruza(m.dataEntrada, m.dataSaida, i)))
            .length,
        liderou: new Set(
            d.liderancas
                .filter(
                    (l) =>
                        l.codigoUsuario === codigo &&
                        cruza(l.inicio, l.fim, i) &&
                        projetos.has(l.codigoProjeto) &&
                        !projetos.get(l.codigoProjeto)!.geral,
                )
                .map((l) => l.codigoProjeto),
        ).size,
        deuCapacitacao: d.capacitacoes.filter((c) => c.instrutor === codigo && dentro(dia(c.data), i)).length,
        assistiu: d.capacitacoes.filter(
            (c) => dentro(dia(c.data), i) && c.presencas.some((p) => p.codigoUsuario === codigo && p.presente === true),
        ).length,
    };
}

const temAlgo = (c: ReturnType<typeof contarPessoa>) =>
    c.concluidas + c.projetos + c.liderou + c.deuCapacitacao + c.assistiu > 0 || c.horasEstimadas !== null;

/** Quem aparece: teve período na alçada no intervalo; com `todas`, também quem teve qualquer número. */
function pessoasDoRelatorio(d: DadosRelatorio, alcada: Alcada, projetos: Map<string, ProjetoRel>, i: Intervalo): PessoaRel[] {
    const comPeriodo = teveNaAlcada(d, alcada, i);
    return d.pessoas
        .filter((p) => comPeriodo.has(p.codigo) || (alcada.todas && temAlgo(contarPessoa(d, projetos, p.codigo, i))))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function calcularContribuicao(d: DadosRelatorio, alcada: Alcada, i: Intervalo, classe: string | null = null): LinhaContribuicao[] {
    const projetos = projetosDaAlcada(d, alcada, classe);
    return pessoasDoRelatorio(d, alcada, projetos, i).map((p) => ({ ...p, ...contarPessoa(d, projetos, p.codigo, i) }));
}

export function calcularAlocacao(d: DadosRelatorio, alcada: Alcada, ano: number, medida: Medida): LinhaAlocacao[] {
    const projetos = projetosDaAlcada(d, alcada);
    const meses = Array.from({ length: 12 }, (_, m) => ({ de: new Date(Date.UTC(ano, m, 1)), ate: new Date(Date.UTC(ano, m + 1, 0)) }));
    return pessoasDoRelatorio(d, alcada, projetos, { de: meses[0].de, ate: meses[11].ate }).map((p) => {
        const valores = meses.map((mes) => {
            if (mes.de.getTime() > d.hoje.getTime()) return null;
            const c = contarPessoa(d, projetos, p.codigo, mes);
            return medida === "concluidas" ? c.concluidas : c.projetos;
        });
        return { ...p, meses: valores, total: valores.reduce<number>((s, v) => s + (v ?? 0), 0) };
    });
}

export function calcularResumo(
    d: DadosRelatorio,
    eventos: EventoRel[],
    alcada: Alcada,
    i: Intervalo,
    agrupar: AgruparResumo = "area",
    classe: string | null = null,
): Resumo {
    const projetos = projetosDaAlcada(d, alcada, classe);
    const tarefas = d.tarefas.filter((t) => projetos.has(t.codigoProjeto));
    const doPeriodo = eventos.filter((e) => projetos.has(e.codigoProjeto) && dentro(diaNoFuso(e.em), i));
    const contar = (tipo: string) => doPeriodo.filter((e) => e.tipo === tipo).length;

    const linhaDe = (codigo: string | null, nome: string, daArea: TarefaRel[]): LinhaResumo => {
        const concluidas = daArea.filter((t) => concluidaEm(t, i));
        return {
            codigo,
            nome,
            concluidas: concluidas.length,
            noPrazo: porcentagem(concluidas.filter(noPrazo).length, concluidas.length),
            atrasadas: daArea.filter((t) => atrasadaHoje(t, d.hoje)).length,
        };
    };
    const temNumero = (l: LinhaResumo) => l.concluidas + l.atrasadas > 0;
    let linhas: LinhaResumo[];
    if (agrupar === "projeto") {
        // Sem histórico de status: entra o projeto com algum número ou cujas datas cruzam o período.
        // O geral (prazo 2099-12-31) cruzaria todo período: só entra com algum número.
        linhas = [...projetos.values()]
            .map((p) => ({
                p,
                l: linhaDe(
                    p.codigo,
                    p.nome,
                    tarefas.filter((t) => t.codigoProjeto === p.codigo),
                ),
            }))
            .filter(({ p, l }) => temNumero(l) || (!p.geral && cruza(p.dataInicio, p.dataFim, i)))
            .map(({ l }) => l)
            .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } else {
        // Cada área conta só os projetos ligados direto a ela (sem somar as subáreas); inativa só com algum número.
        const areaDaTarefa = (t: TarefaRel) => projetos.get(t.codigoProjeto)!.codigoArea;
        linhas = d.areas
            .filter((a) => alcada.todas || alcada.areas.has(a.codigo))
            .map((a) => ({
                a,
                l: linhaDe(
                    a.codigo,
                    a.nome,
                    tarefas.filter((t) => areaDaTarefa(t) === a.codigo),
                ),
            }))
            .filter(({ a, l }) => a.ativa || temNumero(l))
            .map(({ l }) => l)
            .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        if (alcada.todas) {
            const semArea = linhaDe(
                null,
                "Sem área",
                tarefas.filter((t) => areaDaTarefa(t) === null),
            );
            if (temNumero(semArea)) linhas.push(semArea);
        }
    }

    return {
        totais: {
            criadas: contar("criada"),
            concluidas: tarefas.filter((t) => concluidaEm(t, i)).length,
            atrasadasAgora: tarefas.filter((t) => atrasadaHoje(t, d.hoje)).length,
            enviadasAnalise: contar("enviada_analise"),
            aprovadas: contar("aprovada"),
            devolvidas: contar("devolvida"),
        },
        linhas,
    };
}
