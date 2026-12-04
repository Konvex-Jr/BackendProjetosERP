import {
    alcadaDe,
    calcularAlocacao,
    calcularContribuicao,
    calcularResumo,
    DadosRelatorio,
    ProjetoRel,
    TarefaRel,
} from "../source/domain/service/relatorios";
import { Permissao } from "../source/shared/seguranca/catalogoPermissoes";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const intervalo = (de: string, ate: string) => ({ de: d(de), ate: d(ate) });
const TODAS = { todas: true, areas: new Set<string>() };
const SO_PROJETOS = { todas: false, areas: new Set(["projetos", "inovacao"]) };

const AREAS = [
    { codigo: "projetos", nome: "Projetos", codigoAreaPai: null, ativa: true },
    { codigo: "inovacao", nome: "Inovação", codigoAreaPai: "projetos", ativa: true },
    { codigo: "marketing", nome: "Marketing", codigoAreaPai: null, ativa: true },
    { codigo: "redes", nome: "Redes", codigoAreaPai: "marketing", ativa: true },
];

function projeto(codigo: string, codigoArea: string | null, extra: Partial<ProjetoRel> = {}): ProjetoRel {
    return {
        codigo,
        nome: codigo.toUpperCase(),
        codigoArea,
        classe: null,
        dataInicio: d("2026-01-01"),
        dataFim: d("2026-12-31"),
        geral: false,
        participacoes: [],
        ...extra,
    };
}
function tarefa(codigoProjeto: string, responsaveis: string[], extra: Partial<TarefaRel> = {}): TarefaRel {
    return {
        codigoProjeto,
        responsaveis,
        status: "concluida",
        dataFim: d("2026-10-20"),
        dataConclusao: d("2026-10-15"),
        horasEstimadas: null,
        ...extra,
    };
}
function dados(extra: Partial<DadosRelatorio> = {}): DadosRelatorio {
    return {
        tarefas: [],
        projetos: [projeto("p1", "projetos"), projeto("m1", "marketing"), projeto("g1", "projetos", { geral: true })],
        capacitacoes: [],
        periodos: [
            { codigoUsuario: "ana", codigoArea: "projetos", inicio: d("2026-01-01"), fim: null },
            { codigoUsuario: "rui", codigoArea: "marketing", inicio: d("2026-01-01"), fim: null },
        ],
        liderancas: [],
        pessoas: [
            { codigo: "ana", nome: "Ana", foto: null, naEj: true },
            { codigo: "rui", nome: "Rui", foto: null, naEj: true },
        ],
        areas: AREAS,
        hoje: d("2026-12-02"),
        ...extra,
    };
}
const linha = (linhas: any[], codigo: string) => linhas.find((l) => l.codigo === codigo);

describe("alçada dos relatórios", () => {
    const comCargo = (permissoes: string[], codigoArea?: string) =>
        ({ codigo: "x", permissoes, cargo: codigoArea ? { codigo: "c", nome: "Gerente", posicao: 3, codigoArea } : null }) as any;

    test("verTodos vê toda a EJ", () => {
        expect(alcadaDe(comCargo([Permissao.RELATORIOS_VER_TODOS, Permissao.RELATORIOS_VER_DA_AREA], "projetos"), AREAS)?.todas).toBe(true);
    });

    test("gerente de Marketing (fora da árvore de Projetos) vê Marketing e as subáreas", () => {
        expect([...alcadaDe(comCargo([Permissao.RELATORIOS_VER_DA_AREA], "marketing"), AREAS)!.areas].sort()).toEqual([
            "marketing",
            "redes",
        ]);
    });

    test("gerente de Projetos vê também a Inovação", () => {
        expect([...alcadaDe(comCargo([Permissao.RELATORIOS_VER_DA_AREA], "projetos"), AREAS)!.areas].sort()).toEqual([
            "inovacao",
            "projetos",
        ]);
    });

    test("verDaArea sem cargo fica com alçada vazia; sem permissão, nula", () => {
        expect(alcadaDe(comCargo([Permissao.RELATORIOS_VER_DA_AREA]), AREAS)).toEqual({ todas: false, areas: new Set() });
        expect(alcadaDe(comCargo([Permissao.ESTRATEGIA_VER], "projetos"), AREAS)).toBeNull();
    });
});

describe("contribuição", () => {
    test("conta concluídas no intervalo e a % no prazo", () => {
        const r = calcularContribuicao(
            dados({ tarefas: [tarefa("p1", ["ana"]), tarefa("p1", ["ana"], { dataConclusao: d("2026-10-25") })] }),
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "ana")).toMatchObject({ concluidas: 2, noPrazo: 50 });
    });

    test("concluída no dia do prazo está no prazo; fora do intervalo não conta", () => {
        const r = calcularContribuicao(
            dados({
                tarefas: [
                    tarefa("p1", ["ana"], { dataConclusao: d("2026-10-20") }),
                    tarefa("p1", ["ana"], { dataConclusao: d("2026-09-30") }),
                ],
            }),
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "ana")).toMatchObject({ concluidas: 1, noPrazo: 100 });
    });

    test("tarefa reaberta (sem data de conclusão) não conta", () => {
        const r = calcularContribuicao(
            dados({ tarefas: [tarefa("p1", ["ana"], { dataConclusao: null, status: "andamento" })] }),
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "ana")).toMatchObject({ concluidas: 0, noPrazo: null });
    });

    test("cada responsável conta a tarefa inteira", () => {
        const r = calcularContribuicao(dados({ tarefas: [tarefa("p1", ["ana", "rui"])] }), TODAS, intervalo("2026-10-01", "2026-10-31"));
        expect(linha(r, "ana").concluidas).toBe(1);
        expect(linha(r, "rui").concluidas).toBe(1);
    });

    test("horas em branco ficam nulas, nunca 0", () => {
        const i = intervalo("2026-10-01", "2026-10-31");
        expect(linha(calcularContribuicao(dados({ tarefas: [tarefa("p1", ["ana"])] }), TODAS, i), "ana").horasEstimadas).toBeNull();
        const r = calcularContribuicao(dados({ tarefas: [tarefa("p1", ["ana"], { horasEstimadas: 3 }), tarefa("p1", ["ana"])] }), TODAS, i);
        expect(linha(r, "ana").horasEstimadas).toBe(3);
    });

    test("projetos: participação que cruza o intervalo; geral não conta, mas a tarefa dele sim", () => {
        const participa = { codigoUsuario: "ana", dataEntrada: d("2026-10-01"), dataSaida: d("2026-10-15") };
        const base = dados({
            projetos: [
                projeto("p1", "projetos", { participacoes: [participa] }),
                projeto("g1", "projetos", { geral: true, participacoes: [participa] }),
            ],
            tarefas: [tarefa("g1", ["ana"])],
        });
        expect(linha(calcularContribuicao(base, TODAS, intervalo("2026-10-16", "2026-10-31")), "ana").projetos).toBe(0);
        const r = calcularContribuicao(base, TODAS, intervalo("2026-10-10", "2026-10-20"));
        expect(linha(r, "ana")).toMatchObject({ projetos: 1, concluidas: 1 });
    });

    test("liderou: liderança que cruza o intervalo, fim exclusivo; geral não conta", () => {
        const base = dados({
            liderancas: [
                { codigo: "l1", codigoProjeto: "p1", codigoUsuario: "ana", inicio: d("2026-09-01"), fim: d("2026-10-01") },
                { codigo: "l2", codigoProjeto: "g1", codigoUsuario: "ana", inicio: d("2026-09-01"), fim: null },
            ],
        });
        expect(linha(calcularContribuicao(base, TODAS, intervalo("2026-10-01", "2026-10-31")), "ana").liderou).toBe(0);
        expect(linha(calcularContribuicao(base, TODAS, intervalo("2026-09-15", "2026-10-31")), "ana").liderou).toBe(1);
    });

    test("capacitações: instrutor conta como deu; só presença marcada conta como assistiu", () => {
        const r = calcularContribuicao(
            dados({
                capacitacoes: [
                    { data: d("2026-10-05"), instrutor: "ana", presencas: [{ codigoUsuario: "rui", presente: true }] },
                    { data: d("2026-10-06"), instrutor: "rui", presencas: [{ codigoUsuario: "ana", presente: null }] },
                    { data: d("2026-11-06"), instrutor: "ana", presencas: [] },
                ],
            }),
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "ana")).toMatchObject({ deuCapacitacao: 1, assistiu: 0 });
        expect(linha(r, "rui")).toMatchObject({ deuCapacitacao: 1, assistiu: 1 });
    });

    test("alçada da área: tarefa de projeto de outra área não conta, e a pessoa aparece com zero", () => {
        const r = calcularContribuicao(dados({ tarefas: [tarefa("m1", ["ana"])] }), SO_PROJETOS, intervalo("2026-10-01", "2026-10-31"));
        expect(linha(r, "ana").concluidas).toBe(0);
        expect(linha(r, "rui")).toBeUndefined();
    });

    test("toda a EJ: aparece quem saiu e teve atividade, sem período no intervalo", () => {
        const r = calcularContribuicao(
            dados({
                pessoas: [...dados().pessoas, { codigo: "eva", nome: "Eva", foto: null, naEj: false }],
                tarefas: [tarefa("p1", ["eva"])],
            }),
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "eva")).toMatchObject({ concluidas: 1, naEj: false });
    });

    test("período encerrado antes do intervalo não lista a pessoa sem atividade", () => {
        const r = calcularContribuicao(
            dados({ periodos: [{ codigoUsuario: "ana", codigoArea: "projetos", inicio: d("2026-01-01"), fim: d("2026-10-01") }] }),
            SO_PROJETOS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(linha(r, "ana")).toBeUndefined();
    });
});

describe("alocação", () => {
    test("concluídas por mês, meses futuros nulos e total", () => {
        const r = calcularAlocacao(
            dados({
                tarefas: [
                    tarefa("p1", ["ana"], { dataConclusao: d("2026-03-10") }),
                    tarefa("p1", ["ana"], { dataConclusao: d("2026-03-31") }),
                ],
            }),
            TODAS,
            2026,
            "concluidas",
        );
        const ana = linha(r, "ana");
        expect(ana.meses[2]).toBe(2);
        expect(ana.meses[0]).toBe(0);
        expect(ana.meses[11]).toBe(0);
        expect(r[0].meses).toHaveLength(12);
        expect(ana.total).toBe(2);
        const futuro = calcularAlocacao(dados({ hoje: d("2026-05-15") }), TODAS, 2026, "concluidas");
        expect(linha(futuro, "ana").meses.slice(5)).toEqual([null, null, null, null, null, null, null]);
    });

    test("projetos ativos no mês pela participação", () => {
        const r = calcularAlocacao(
            dados({
                projetos: [
                    projeto("p1", "projetos", {
                        participacoes: [{ codigoUsuario: "ana", dataEntrada: d("2026-02-20"), dataSaida: d("2026-04-01") }],
                    }),
                ],
            }),
            TODAS,
            2026,
            "projetos",
        );
        expect(linha(r, "ana").meses.slice(0, 5)).toEqual([0, 1, 1, 0, 0]);
    });
});

describe("resumo", () => {
    const evento = (tipo: string, em: string, codigoProjeto = "p1") => ({ tipo, codigoProjeto, em: new Date(em) });

    test("conta eventos pelo dia de São Paulo e atrasadas agora ignora o período", () => {
        const r = calcularResumo(
            dados({
                tarefas: [
                    tarefa("p1", ["ana"]),
                    tarefa("p1", ["ana"], { status: "andamento", dataConclusao: null, dataFim: d("2026-12-01") }),
                    tarefa("p1", ["ana"], { status: "analise", dataConclusao: null, dataFim: d("2026-11-01") }),
                ],
            }),
            [
                evento("criada", "2026-10-10T12:00:00Z"),
                evento("enviada_analise", "2026-10-11T12:00:00Z"),
                evento("aprovada", "2026-10-12T12:00:00Z"),
                evento("devolvida", "2026-10-12T13:00:00Z"),
                // 01:00 UTC de 01/11 ainda é 31/10 em São Paulo.
                evento("criada", "2026-11-01T01:00:00Z"),
                evento("criada", "2026-11-01T12:00:00Z"),
            ],
            TODAS,
            intervalo("2026-10-01", "2026-10-31"),
        );
        expect(r.totais).toEqual({ criadas: 2, concluidas: 1, atrasadasAgora: 1, enviadasAnalise: 1, aprovadas: 1, devolvidas: 1 });
    });

    test("tabela por área: áreas da alçada, sem tarefas com zero; Sem área só para toda a EJ", () => {
        const base = dados({
            projetos: [projeto("p1", "projetos"), projeto("m1", "marketing"), projeto("s1", null)],
            tarefas: [tarefa("p1", ["ana"]), tarefa("s1", ["ana"])],
        });
        const i = intervalo("2026-10-01", "2026-10-31");
        const area = calcularResumo(base, [], SO_PROJETOS, i).linhas;
        expect(area.map((a) => a.nome)).toEqual(["Inovação", "Projetos"]);
        expect(area.find((a) => a.codigo === "inovacao")).toEqual({
            codigo: "inovacao",
            nome: "Inovação",
            concluidas: 0,
            noPrazo: null,
            atrasadas: 0,
        });
        expect(calcularResumo(base, [], SO_PROJETOS, i).totais.concluidas).toBe(1);
        const todas = calcularResumo(base, [], TODAS, i).linhas;
        expect(todas.find((a) => a.codigo === null)).toMatchObject({ nome: "Sem área", concluidas: 1 });
    });
});

describe("sessão 35b", () => {
    const i = intervalo("2026-10-01", "2026-10-31");

    test("contribuição conta as concluídas depois do prazo em comAtraso", () => {
        const base = dados({
            tarefas: [
                tarefa("p1", ["ana"]),
                tarefa("p1", ["ana"], { dataConclusao: d("2026-10-25") }),
                tarefa("p1", ["ana", "rui"], { dataConclusao: d("2026-10-21") }),
                tarefa("p1", ["ana"], { dataConclusao: d("2026-09-25") }),
            ],
        });
        const linhas = calcularContribuicao(base, TODAS, i);
        expect(linha(linhas, "ana")).toMatchObject({ concluidas: 3, comAtraso: 2, noPrazo: 33 });
        expect(linha(linhas, "rui").comAtraso).toBe(1);
    });

    test("concluída no próprio dia do prazo, com horário, não conta como atraso", () => {
        const base = dados({ tarefas: [tarefa("p1", ["ana"], { dataConclusao: new Date("2026-10-20T15:00:00Z") })] });
        expect(linha(calcularContribuicao(base, TODAS, i), "ana").comAtraso).toBe(0);
    });

    test("filtro de classe recorta tarefas, projetos e liderou, mas não capacitações", () => {
        const base = dados({
            projetos: [
                projeto("p1", "projetos", {
                    classe: "a",
                    participacoes: [{ codigoUsuario: "ana", dataEntrada: d("2026-01-01"), dataSaida: null }],
                }),
                projeto("p2", "projetos", {
                    classe: "b",
                    participacoes: [{ codigoUsuario: "ana", dataEntrada: d("2026-01-01"), dataSaida: null }],
                }),
            ],
            tarefas: [tarefa("p1", ["ana"]), tarefa("p2", ["ana"])],
            liderancas: [{ codigo: "l1", codigoProjeto: "p2", codigoUsuario: "ana", inicio: d("2026-01-01"), fim: null }],
            capacitacoes: [{ data: d("2026-10-10"), instrutor: "ana", presencas: [] }],
        });
        expect(linha(calcularContribuicao(base, TODAS, i, "a"), "ana")).toMatchObject({
            concluidas: 1,
            projetos: 1,
            liderou: 0,
            deuCapacitacao: 1,
        });
        expect(linha(calcularContribuicao(base, TODAS, i), "ana")).toMatchObject({ concluidas: 2, projetos: 2, liderou: 1 });
    });

    test("resumo por área: área inativa só aparece com algum número", () => {
        const areas = [...AREAS, { codigo: "velha", nome: "Velha", codigoAreaPai: null, ativa: false }];
        const sem = dados({ areas, projetos: [projeto("v1", "velha")] });
        expect(calcularResumo(sem, [], TODAS, i).linhas.map((l) => l.nome)).not.toContain("Velha");
        const com = dados({ areas, projetos: [projeto("v1", "velha")], tarefas: [tarefa("v1", ["ana"])] });
        expect(linha(calcularResumo(com, [], TODAS, i).linhas, "velha")).toMatchObject({ nome: "Velha", concluidas: 1 });
    });

    test("resumo por área não soma as subáreas na área-mãe", () => {
        const base = dados({
            projetos: [projeto("p1", "projetos"), projeto("i1", "inovacao")],
            tarefas: [tarefa("p1", ["ana"]), tarefa("i1", ["ana", "rui"])],
        });
        const linhas = calcularResumo(base, [], SO_PROJETOS, i).linhas;
        expect(linha(linhas, "projetos").concluidas).toBe(1);
        expect(linha(linhas, "inovacao").concluidas).toBe(1);
    });

    test("resumo por projeto: projetos da alçada com número ou datas que cruzam o período", () => {
        const base = dados({
            projetos: [
                projeto("p1", "projetos"),
                projeto("antigo", "projetos", { dataInicio: d("2026-01-01"), dataFim: d("2026-03-01") }),
                projeto("m1", "marketing"),
                projeto("g1", "projetos", { geral: true }),
            ],
            tarefas: [tarefa("p1", ["ana"], { dataConclusao: d("2026-10-25") }), tarefa("m1", ["rui"])],
        });
        const r = calcularResumo(base, [], SO_PROJETOS, i, "projeto");
        // O geral sem número fica fora (o prazo 2099 cruzaria todo período); com número, entra.
        expect(r.linhas.map((l) => l.codigo).sort()).toEqual(["p1"]);
        const comGeral = { ...base, tarefas: [...base.tarefas, tarefa("g1", ["ana"])] };
        expect(
            calcularResumo(comGeral, [], SO_PROJETOS, i, "projeto")
                .linhas.map((l) => l.codigo)
                .sort(),
        ).toEqual(["g1", "p1"]);
        expect(linha(r.linhas, "p1")).toMatchObject({ nome: "P1", concluidas: 1, noPrazo: 0, atrasadas: 0 });
    });

    test("resumo com classe recorta totais e linhas", () => {
        const base = dados({
            projetos: [projeto("p1", "projetos", { classe: "a" }), projeto("p2", "projetos", { classe: "b" })],
            tarefas: [tarefa("p1", ["ana"]), tarefa("p2", ["ana"])],
        });
        const r = calcularResumo(base, [{ tipo: "criada", codigoProjeto: "p2", em: d("2026-10-05") }], TODAS, i, "projeto", "a");
        expect(r.totais).toMatchObject({ concluidas: 1, criadas: 0 });
        expect(r.linhas.map((l) => l.codigo)).toEqual(["p1"]);
    });
});
