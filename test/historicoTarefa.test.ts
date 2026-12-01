import Tarefa, { DadosCronograma } from "../source/domain/entity/Tarefa";
import ItemChecklistTarefa from "../source/domain/entity/ItemChecklistTarefa";
import Usuario from "../source/domain/entity/Usuario";
import { eventosDaMudanca } from "../source/domain/service/historicoTarefa";
import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";

const HOJE = new Date("2026-11-16T00:00:00.000Z");

/** Cópia da tarefa com campos trocados (só para o teste). */
function copia(
    t: Tarefa,
    m: Partial<{
        titulo: string;
        descricao: string | null;
        dataInicio: Date;
        dataFim: Date;
        responsaveis: Usuario[];
        checklist: ItemChecklistTarefa[];
        dependeDe: string[];
        cronograma: DadosCronograma;
    }>,
) {
    return new Tarefa(
        t.projeto,
        m.titulo ?? t.titulo,
        m.dataInicio ?? t.dataInicio,
        m.dataFim ?? t.dataFim,
        t.status,
        m.descricao !== undefined ? m.descricao : t.descricao,
        t.dataConclusao,
        m.dependeDe ?? t.dependeDe,
        m.responsaveis ?? t.responsaveis,
        m.checklist ?? t.checklist,
        t.codigo,
        t.concluidaPor,
        t.criadaPor,
        t.coluna,
        m.cronograma ?? { codigoFase: t.codigoFase, prontoQuando: t.prontoQuando, horasEstimadas: t.horasEstimadas },
    );
}

async function preparar() {
    const ctx = await criarContexto();
    const projeto = await criarProjeto(ctx.factory, ctx.membro);
    const tarefa = await criarTarefa(ctx.factory, ctx.membro, projeto);
    const coluna = (nome: string) => projeto.colunas.find((c) => c.nome === nome)!;
    const em = (t: Tarefa, nome: string) => t.naColuna(coluna(nome), HOJE, ctx.membro);
    return { ...ctx, projeto, tarefa, coluna, em };
}

describe("eventosDaMudanca (sessão 32b)", () => {
    it("tarefa nova: só criada, com coluna, responsáveis, início e prazo", async () => {
        const { tarefa } = await preparar();
        const eventos = eventosDaMudanca(null, tarefa, null);
        expect(eventos).toHaveLength(1);
        expect(eventos[0].tipo).toBe("criada");
        expect(eventos[0].dados).toMatchObject({
            coluna: tarefa.coluna.codigo,
            responsaveis: tarefa.responsaveis.map((r) => r.codigo),
            dataInicio: tarefa.dataInicio.toISOString().slice(0, 10),
            dataFim: tarefa.dataFim.toISOString().slice(0, 10),
        });
    });

    it("tarefa nova já em Em análise ou Concluído grava também enviada_analise ou concluida", async () => {
        const { tarefa, em } = await preparar();
        expect(eventosDaMudanca(null, em(tarefa, "Em análise"), "pedido").map((e) => e.tipo)).toEqual(["criada", "enviada_analise"]);
        expect(eventosDaMudanca(null, em(tarefa, "Concluído"), null).map((e) => e.tipo)).toEqual(["criada", "concluida"]);
    });

    it("pedido de revisão vira enviada_analise com a coluna de origem", async () => {
        const { tarefa, coluna, em } = await preparar();
        const depois = em(tarefa, "Em análise");
        expect(eventosDaMudanca(tarefa, depois, "pedido")).toEqual([
            { tipo: "enviada_analise", dados: { colunaDe: tarefa.coluna.codigo, colunaPara: coluna("Em análise").codigo } },
        ]);
    });

    it("aprovação e devolução", async () => {
        const { tarefa, em } = await preparar();
        const analise = em(tarefa, "Em análise");
        expect(eventosDaMudanca(analise, em(analise, "Concluído"), "aprovada").map((e) => e.tipo)).toEqual(["aprovada"]);
        expect(eventosDaMudanca(analise, em(analise, "Fazendo"), "devolvida").map((e) => e.tipo)).toEqual(["devolvida"]);
    });

    it("concluída direto e reaberta", async () => {
        const { tarefa, em } = await preparar();
        const concluida = em(tarefa, "Concluído");
        expect(eventosDaMudanca(tarefa, concluida, null).map((e) => e.tipo)).toEqual(["concluida"]);
        expect(eventosDaMudanca(concluida, em(concluida, "Fazendo"), null).map((e) => e.tipo)).toEqual(["reaberta"]);
    });

    it("coluna comum para comum: movida; só a posição: nada", async () => {
        const { tarefa, em } = await preparar();
        expect(eventosDaMudanca(tarefa, em(tarefa, "Fazendo"), null).map((e) => e.tipo)).toEqual(["movida"]);
        expect(eventosDaMudanca(tarefa, copia(tarefa, {}), null)).toEqual([]);
    });

    it("PUT que muda prazo e responsáveis grava dois eventos", async () => {
        const { tarefa, gerente } = await preparar();
        const depois = copia(tarefa, { dataFim: new Date(tarefa.dataFim.getTime() + 2 * 86_400_000), responsaveis: [gerente] });
        const eventos = eventosDaMudanca(tarefa, depois, null);
        expect(eventos.map((e) => e.tipo)).toEqual(["prazo", "responsaveis"]);
        expect(eventos[1].dados).toEqual({
            incluidos: [gerente.codigo],
            retirados: tarefa.responsaveis.map((r) => r.codigo),
        });
    });

    it("prazo com hora da tela no mesmo dia não gera evento", async () => {
        const { tarefa } = await preparar();
        const mesmoDia = new Date(tarefa.dataFim.getTime() + 15 * 3_600_000);
        expect(eventosDaMudanca(tarefa, copia(tarefa, { dataFim: mesmoDia }), null)).toEqual([]);
    });

    it("título e descrição: um evento cada, com antes e depois", async () => {
        const { tarefa } = await preparar();
        const eventos = eventosDaMudanca(tarefa, copia(tarefa, { titulo: "Novo título", descricao: "Texto novo" }), null);
        expect(eventos).toEqual([
            { tipo: "titulo", dados: { antes: tarefa.titulo, depois: "Novo título" } },
            { tipo: "descricao", dados: { antes: tarefa.descricao, depois: "Texto novo" } },
        ]);
    });

    it("checklist: incluído, retirado, renomeado, marcado e responsável", async () => {
        const { tarefa, membro } = await preparar();
        const a = new ItemChecklistTarefa("A", false, "i-a");
        const b = new ItemChecklistTarefa("B", false, "i-b");
        const c = new ItemChecklistTarefa("C", false, "i-c");
        const antes = copia(tarefa, { checklist: [a, b, c] });
        const depois = copia(tarefa, {
            checklist: [
                new ItemChecklistTarefa("A2", false, "i-a"),
                new ItemChecklistTarefa("B", true, "i-b", membro),
                new ItemChecklistTarefa("D", false, "i-d"),
            ],
        });
        const acoes = eventosDaMudanca(antes, depois, null).map((e) => [e.tipo, e.dados.acao, e.dados.item]);
        expect(acoes).toEqual([
            ["checklist", "renomeado", "i-a"],
            ["checklist", "marcado", "i-b"],
            ["checklist", "responsavel", "i-b"],
            ["checklist", "retirado", "i-c"],
            ["checklist", "incluido", "i-d"],
        ]);
    });

    it("33a: fase, pronto quando, horas e dependências: um evento cada; nada muda, nenhum", async () => {
        const { tarefa } = await preparar();
        expect(eventosDaMudanca(tarefa, copia(tarefa, {}), null)).toEqual([]);
        const depois = copia(tarefa, {
            dependeDe: ["t-x", "t-y"],
            cronograma: { codigoFase: "fase-1", prontoQuando: "Tela aprovada", horasEstimadas: 6 },
        });
        expect(eventosDaMudanca(tarefa, depois, null)).toEqual([
            { tipo: "fase", dados: { antes: null, depois: "fase-1" } },
            { tipo: "pronto_quando", dados: { antes: null, depois: "Tela aprovada" } },
            { tipo: "horas", dados: { antes: null, depois: 6 } },
            { tipo: "dependencias", dados: { incluidas: ["t-x", "t-y"], retiradas: [] } },
        ]);
        const volta = copia(depois, { dependeDe: ["t-y"], cronograma: {} });
        expect(eventosDaMudanca(depois, volta, null).map((e) => [e.tipo, e.dados])).toEqual([
            ["fase", { antes: "fase-1", depois: null }],
            ["pronto_quando", { antes: "Tela aprovada", depois: null }],
            ["horas", { antes: 6, depois: null }],
            ["dependencias", { incluidas: [], retiradas: ["t-x"] }],
        ]);
    });

    it("33b: requisitos incluídos e retirados num evento só; mesma lista em outra ordem, nenhum", async () => {
        const { tarefa } = await preparar();
        const com = copia(tarefa, { cronograma: { requisitos: ["r-1", "r-2"] } });
        expect(eventosDaMudanca(tarefa, com, null)).toEqual([{ tipo: "requisitos", dados: { incluidos: ["r-1", "r-2"], retirados: [] } }]);
        expect(eventosDaMudanca(com, copia(com, { cronograma: { requisitos: ["r-2", "r-1"] } }), null)).toEqual([]);
        expect(eventosDaMudanca(com, copia(com, { cronograma: { requisitos: ["r-2", "r-3"] } }), null)).toEqual([
            { tipo: "requisitos", dados: { incluidos: ["r-3"], retirados: ["r-1"] } },
        ]);
    });
});
