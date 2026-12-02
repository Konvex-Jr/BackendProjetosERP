import Capacitacao from "../source/domain/entity/Capacitacao";
import Tarefa from "../source/domain/entity/Tarefa";
import StatusProjeto from "../source/domain/enum/StatusProjeto";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import { TarefaParaContagem } from "../source/domain/service/ocupacao";
import { cargaDaSemana, equipeSobrecarregada, montarAcao, PedidoParaAprovar } from "../source/domain/service/situacaoAvisos";

const HOJE = new Date("2026-11-18T00:00:00.000Z"); // quarta

function tarefa(
    codigo: string,
    fim: string,
    o: { status?: StatusTarefa; projeto?: StatusProjeto; resp?: string[]; titulo?: string } = {},
): Tarefa {
    return {
        codigo,
        titulo: o.titulo ?? `T ${codigo}`,
        dataFim: new Date(fim),
        status: o.status ?? StatusTarefa.ANDAMENTO,
        projeto: { codigo: "p1", nome: "Proj", status: o.projeto ?? StatusProjeto.EM_EXECUCAO },
        responsaveis: (o.resp ?? ["u1"]).map((c) => ({ codigo: c })),
    } as unknown as Tarefa;
}

function capacitacao(codigo: string, data: string, inscritos: string[], hora = "18:30"): Capacitacao {
    return {
        codigo,
        titulo: `C ${codigo}`,
        data: new Date(data),
        hora,
        inscricaoDe: (u: string) => (inscritos.includes(u) ? { usuario: { codigo: u }, presente: null } : null),
    } as unknown as Capacitacao;
}

const pedido = (t: Tarefa, em: string): PedidoParaAprovar => ({
    tarefa: t,
    pedidoPor: { codigo: "u9", nome: "Bia", foto: null },
    pedidoEm: new Date(em),
});

const montar = (tarefas: Tarefa[], o: { capacitacoes?: Capacitacao[]; paraAprovar?: PedidoParaAprovar[] } = {}) =>
    montarAcao({ codigoUsuario: "u1", hoje: HOJE, tarefas, paraAprovar: o.paraAprovar ?? [], capacitacoes: o.capacitacoes ?? [] });

describe("montarAcao", () => {
    it("pedidos de período (34a): depois das tarefas para aprovar, o mais antigo primeiro", () => {
        const periodo = (codigo: string, em: string) => ({
            motivo: "periodo_para_aprovar" as const,
            pessoa: { codigo: "u7", nome: "Ana", foto: null },
            pedido: { codigo, area: { codigo: "a1", nome: "Pessoas" }, cargo: null, inicio: "2025-03-01", fim: "2025-09-01" },
            pedidoEm: em,
        });
        const emAnalise = tarefa("t1", "2026-11-25T00:00:00Z", { status: StatusTarefa.ANALISE, resp: ["u2"] });
        const r = montarAcao({
            codigoUsuario: "u1",
            hoje: HOJE,
            tarefas: [tarefa("a", "2026-11-16T00:00:00Z"), tarefa("b", "2026-11-18T00:00:00Z")],
            paraAprovar: [pedido(emAnalise, "2026-11-17T10:00:00Z")],
            periodosParaAprovar: [periodo("novo", "2026-11-17T09:00:00.000Z"), periodo("velho", "2026-11-10T09:00:00.000Z")],
            capacitacoes: [],
        });
        expect(r.map((i) => `${i.motivo}:${"tarefa" in i ? i.tarefa.codigo : "pedido" in i ? i.pedido.codigo : ""}`)).toEqual([
            "atrasada:a",
            "para_aprovar:t1",
            "periodo_para_aprovar:velho",
            "periodo_para_aprovar:novo",
            "vence_hoje:b",
        ]);
    });

    it("atrasada com dias, vence hoje, vence amanhã; depois de amanhã fica de fora", () => {
        const r = montar([
            tarefa("a", "2026-11-16T15:00:00Z"),
            tarefa("b", "2026-11-18T15:00:00Z"),
            tarefa("c", "2026-11-19T00:00:00Z"),
            tarefa("d", "2026-11-20T00:00:00Z"),
        ]);
        expect(r).toEqual([
            {
                motivo: "atrasada",
                dias: 2,
                tarefa: { codigo: "a", titulo: "T a", dataFim: "2026-11-16", projeto: { codigo: "p1", nome: "Proj" } },
            },
            { motivo: "vence_hoje", tarefa: expect.objectContaining({ codigo: "b" }) },
            { motivo: "vence_amanha", tarefa: expect.objectContaining({ codigo: "c" }) },
        ]);
    });

    it("ignora concluída, em análise, projeto concluído/arquivado e quem não é responsável", () => {
        const r = montar([
            tarefa("e", "2026-11-10T00:00:00Z", { status: StatusTarefa.ANALISE }),
            tarefa("a", "2026-11-10T00:00:00Z", { status: StatusTarefa.CONCLUIDA }),
            tarefa("b", "2026-11-10T00:00:00Z", { projeto: StatusProjeto.CONCLUIDO }),
            tarefa("c", "2026-11-10T00:00:00Z", { projeto: StatusProjeto.ARQUIVADO }),
            tarefa("d", "2026-11-10T00:00:00Z", { resp: ["u2"] }),
        ]);
        expect(r).toEqual([]);
    });

    it("ordem: atrasadas (mais antigas primeiro), para aprovar (pedido mais antigo), vence hoje, amanhã (por título), capacitações", () => {
        const r = montar(
            [
                tarefa("novo", "2026-11-17T00:00:00Z"),
                tarefa("velho", "2026-11-01T00:00:00Z"),
                tarefa("h", "2026-11-18T00:00:00Z"),
                tarefa("am2", "2026-11-19T00:00:00Z", { titulo: "Zeta" }),
                tarefa("am1", "2026-11-19T00:00:00Z", { titulo: "Alfa" }),
            ],
            {
                paraAprovar: [
                    pedido(tarefa("ap2", "2026-11-25T00:00:00Z", { status: StatusTarefa.ANALISE, resp: ["u2"] }), "2026-11-17T12:00:00Z"),
                    pedido(tarefa("ap1", "2026-11-25T00:00:00Z", { status: StatusTarefa.ANALISE, resp: ["u2"] }), "2026-11-16T12:00:00Z"),
                ],
                capacitacoes: [
                    capacitacao("cAmanha", "2026-11-19T00:00:00Z", ["u1"], "08:00"),
                    capacitacao("cHoje", "2026-11-18T00:00:00Z", ["u1"], "20:00"),
                    capacitacao("naoInscrita", "2026-11-18T00:00:00Z", []),
                    capacitacao("depois", "2026-11-20T00:00:00Z", ["u1"]),
                ],
            },
        );
        expect(
            r.map((i) => `${i.motivo}:${"tarefa" in i ? i.tarefa.codigo : "capacitacao" in i ? i.capacitacao.codigo : i.pedido.codigo}`),
        ).toEqual([
            "atrasada:velho",
            "atrasada:novo",
            "para_aprovar:ap1",
            "para_aprovar:ap2",
            "vence_hoje:h",
            "vence_amanha:am1",
            "vence_amanha:am2",
            "capacitacao:cHoje",
            "capacitacao:cAmanha",
        ]);
        expect(r[0]).toMatchObject({ dias: 17 });
        expect(r[2]).toEqual({
            motivo: "para_aprovar",
            pedidoPor: { codigo: "u9", nome: "Bia", foto: null },
            pedidoEm: "2026-11-16T12:00:00.000Z",
            tarefa: expect.objectContaining({ codigo: "ap1" }),
            podeAprovar: true,
        });
        expect(r[7]).toMatchObject({ quando: "hoje", capacitacao: { codigo: "cHoje", data: "2026-11-18", hora: "20:00" } });
        expect(r[8]).toMatchObject({ quando: "amanha" });
    });

    it("tarefa que a pessoa aprova aparece uma vez só, como para aprovar", () => {
        const t = tarefa("a", "2026-11-10T00:00:00Z");
        const r = montar([t], { paraAprovar: [pedido(t, "2026-11-17T00:00:00Z")] });
        expect(r.map((i) => i.motivo)).toEqual(["para_aprovar"]);
    });
});

describe("cargaDaSemana e equipeSobrecarregada", () => {
    const t = (codigo: string, inicio: string, fim: string, resp: string[], status = StatusTarefa.ANDAMENTO): TarefaParaContagem => ({
        codigo,
        dataInicio: new Date(inicio),
        dataFim: new Date(fim),
        status,
        projetoAtivo: true,
        responsaveis: resp,
    });

    it("abertas da semana (segunda a domingo) + atrasadas com prazo antes da segunda", () => {
        const carga = cargaDaSemana(
            [
                t("semana", "2026-11-16", "2026-11-20", ["u1"]),
                t("domingo", "2026-11-22", "2026-11-30", ["u1"]),
                t("passada", "2026-11-01", "2026-11-12", ["u1"]),
                t("atrasadaNaSemana", "2026-11-16", "2026-11-17", ["u1"]),
                t("proxima", "2026-11-23", "2026-11-25", ["u1"]),
                t("concluida", "2026-11-01", "2026-11-12", ["u1"], StatusTarefa.CONCLUIDA),
                t("analise", "2026-11-01", "2026-11-12", ["u1"], StatusTarefa.ANALISE),
                t("outra", "2026-11-16", "2026-11-20", ["u2"]),
            ],
            ["u1", "u2", "u3"],
            HOJE,
        );
        // semana, domingo, atrasadaNaSemana (abertas) + passada (atrasada de antes da segunda)
        expect(carga.get("u1")).toBe(4);
        expect(carga.get("u2")).toBe(1);
        expect(carga.get("u3")).toBe(0);
    });

    it("só acima do limite; maior carga primeiro e empate por nome", () => {
        const pessoas = [
            { codigo: "a", nome: "Caio", foto: null },
            { codigo: "b", nome: "Bia", foto: "b.webp" },
            { codigo: "c", nome: "Ana", foto: null },
            { codigo: "d", nome: "Davi", foto: null },
        ];
        const carga = new Map([
            ["a", 9],
            ["b", 9],
            ["c", 8],
            ["d", 12],
        ]);
        expect(equipeSobrecarregada(pessoas, carga, 8)).toEqual([
            { codigo: "d", nome: "Davi", foto: null, carga: 12 },
            { codigo: "b", nome: "Bia", foto: "b.webp", carga: 9 },
            { codigo: "a", nome: "Caio", foto: null, carga: 9 },
        ]);
    });
});
