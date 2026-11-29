import StatusTarefa from "../source/domain/enum/StatusTarefa";
import { TarefaParaContagem, contarOcupacao, segundaDaSemana, tarefasDaContagem } from "../source/domain/service/ocupacao";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

function tarefa(p: Partial<TarefaParaContagem> = {}): TarefaParaContagem {
    return {
        codigo: "T1",
        dataInicio: d("2026-12-01"),
        dataFim: d("2026-12-12"),
        status: StatusTarefa.PENDENTE,
        projetoAtivo: true,
        responsaveis: ["U1"],
        ...p,
    };
}

const contar = (tarefas: TarefaParaContagem[], de: string, ate: string, hoje: string, projetos = new Map<string, number>()) =>
    contarOcupacao(tarefas, projetos, ["U1"], d(de), d(ate), d(hoje))[0];

describe("segundaDaSemana", () => {
    it("domingo volta para a segunda anterior", () => {
        expect(segundaDaSemana(d("2026-11-29")).toISOString()).toBe(d("2026-11-23").toISOString());
    });
});

describe("contarOcupacao (sessão 32b)", () => {
    it("tarefa que cruza o período e vence nele: aberta e vence", () => {
        expect(contar([tarefa()], "2026-12-08", "2026-12-14", "2026-12-08")).toEqual({
            codigoUsuario: "U1",
            abertas: 1,
            vencem: 1,
            atrasadas: 0,
            emAnalise: 0,
            projetos: 0,
        });
    });

    it("tarefa que cruza o período e vence depois: aberta, não vence", () => {
        expect(contar([tarefa({ dataFim: d("2026-12-20") })], "2026-12-08", "2026-12-14", "2026-12-08")).toMatchObject({
            abertas: 1,
            vencem: 0,
        });
    });

    it("tarefa que venceu antes do período e antes de hoje: só atrasada", () => {
        expect(contar([tarefa({ dataFim: d("2026-12-05") })], "2026-12-08", "2026-12-14", "2026-12-10")).toMatchObject({
            abertas: 0,
            vencem: 0,
            atrasadas: 1,
        });
    });

    it("atrasada conta mesmo num período do passado", () => {
        expect(contar([tarefa({ dataFim: d("2026-12-05") })], "2025-01-01", "2025-12-31", "2026-12-10")).toMatchObject({
            abertas: 0,
            atrasadas: 1,
        });
    });

    it("em análise: não é aberta nem atrasada, conta em emAnalise", () => {
        expect(
            contar([tarefa({ status: StatusTarefa.ANALISE, dataFim: d("2026-12-05") })], "2026-12-01", "2026-12-14", "2026-12-10"),
        ).toMatchObject({ abertas: 0, vencem: 0, atrasadas: 0, emAnalise: 1 });
    });

    it("concluída não conta", () => {
        expect(contar([tarefa({ status: StatusTarefa.CONCLUIDA })], "2026-12-01", "2026-12-14", "2026-12-02")).toMatchObject({
            abertas: 0,
            vencem: 0,
            atrasadas: 0,
            emAnalise: 0,
        });
    });

    it("projeto não ativo não conta", () => {
        expect(contar([tarefa({ projetoAtivo: false, dataFim: d("2026-12-05") })], "2026-12-01", "2026-12-14", "2026-12-10")).toMatchObject(
            {
                abertas: 0,
                atrasadas: 0,
            },
        );
    });

    it("datas com hora vinda da tela contam no dia", () => {
        const t = tarefa({ dataInicio: d("2026-12-14"), dataFim: new Date("2026-12-14T15:00:00Z") });
        expect(contar([t], "2026-12-08", "2026-12-14", "2026-12-08")).toMatchObject({ abertas: 1, vencem: 1 });
        expect(contar([t], "2026-12-15", "2026-12-21", "2026-12-08")).toMatchObject({ abertas: 0 });
    });

    it("tarefa de outra pessoa não conta", () => {
        expect(contar([tarefa({ responsaveis: ["U2"] })], "2026-12-01", "2026-12-14", "2026-12-02")).toMatchObject({ abertas: 0 });
    });

    it("pessoa sem tarefa aparece com zeros; projetos vem do mapa", () => {
        expect(contar([], "2026-12-01", "2026-12-14", "2026-12-02", new Map([["U1", 3]]))).toEqual({
            codigoUsuario: "U1",
            abertas: 0,
            vencem: 0,
            atrasadas: 0,
            emAnalise: 0,
            projetos: 3,
        });
    });
});

describe("tarefasDaContagem", () => {
    it("diz em que grupo a tarefa entra para a pessoa", () => {
        expect(tarefasDaContagem(tarefa(), "U1", d("2026-12-08"), d("2026-12-14"), d("2026-12-08"))).toEqual({
            aberta: true,
            vence: true,
            atrasada: false,
            emAnalise: false,
        });
        expect(tarefasDaContagem(tarefa(), "U2", d("2026-12-08"), d("2026-12-14"), d("2026-12-08"))).toEqual({
            aberta: false,
            vence: false,
            atrasada: false,
            emAnalise: false,
        });
    });
});
