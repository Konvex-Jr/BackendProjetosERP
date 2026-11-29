import Usuario from "../../source/domain/entity/Usuario";
import Projeto from "../../source/domain/entity/Projeto";
import { criarContexto, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 32b: histórico das tarefas gravado pelas rotas e lido em GET /tarefas/:codigo/historico. */
describe("Histórico das tarefas (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lia: Usuario; // líder: aprova
    let bia: Usuario;
    let col: Record<string, string>;
    const corpo = (extra: object = {}) => ({
        codigoProjeto: "proj-time",
        titulo: "Levantar requisitos",
        dataInicio: "2026-10-12T12:00:00.000Z",
        dataFim: "2026-10-16T12:00:00.000Z",
        prioridade: "P2",
        codigosResponsaveis: [bia.codigo],
        ...extra,
    });
    const historico = async (codigo: string, usuario: Usuario = ctx.membro) =>
        servidor.chamar("get", `/tarefas/${codigo}/historico`, { usuario });
    const tipos = async (codigo: string) => (await historico(codigo)).corpo.map((e: any) => e.tipo);
    const mover = (usuario: Usuario, codigo: string, coluna: string) =>
        servidor.chamar("patch", `/tarefas/${codigo}/coluna`, { usuario, corpo: { codigoColuna: col[coluna] } });

    beforeEach(async () => {
        ctx = await criarContexto();
        lia = comPapel(new Usuario("Lia", "lia@konvex.com.br", true, "x", ctx.senioridade, "usr-lia"), "membro");
        bia = comPapel(new Usuario("Bia", "bia@konvex.com.br", true, "x", ctx.senioridade, "usr-bia"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(lia);
        await ctx.factory.criarUsuarioRepository().criar(bia);
        const projeto = await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Time", "d", dataInicio, dataFim, undefined, [ctx.membro, lia, bia], "proj-time", { lider: lia }));
        col = Object.fromEntries(projeto.colunas.map((c) => [c.nome, c.codigo]));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("criar grava criada com o autor e o nome dele", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        const r = await historico(t.codigo);
        expect(r.status).toBe(200);
        expect(r.corpo).toHaveLength(1);
        expect(r.corpo[0]).toMatchObject({ tipo: "criada", autor: { codigo: ctx.membro.codigo, nome: ctx.membro.nome } });
        expect(r.corpo[0].dados.coluna).toEqual({ codigo: col["A fazer"], nome: "A fazer" });
        expect(r.corpo[0].dados.responsaveis).toEqual([{ codigo: bia.codigo, nome: "Bia" }]);
    });

    it("criar já em Concluído por quem não aprova grava criada e enviada_analise, na coluna Em análise", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo({ codigoColuna: col["Concluído"] }) }))
            .corpo;
        const r = await historico(t.codigo);
        expect(r.corpo.map((e: any) => e.tipo)).toEqual(["criada", "enviada_analise"]);
        expect(r.corpo[0].dados.coluna.nome).toBe("Em análise");
    });

    it("pedido de revisão, aprovação e reabertura", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        await mover(bia, t.codigo, "Concluído"); // Bia não aprova: vira pedido
        await mover(lia, t.codigo, "Concluído"); // Lia aprova
        await mover(lia, t.codigo, "Fazendo"); // reabre
        expect(await tipos(t.codigo)).toEqual(["criada", "enviada_analise", "aprovada", "reaberta"]);
        const r = await historico(t.codigo);
        expect(r.corpo[1].dados.colunaPara).toEqual({ codigo: col["Em análise"], nome: "Em análise" });
        expect(r.corpo[2].autor.nome).toBe("Lia");
    });

    it("devolver um pedido grava devolvida", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        await mover(bia, t.codigo, "Concluído");
        await mover(lia, t.codigo, "Fazendo");
        expect(await tipos(t.codigo)).toEqual(["criada", "enviada_analise", "devolvida"]);
    });

    it("reordenar na mesma coluna não grava nada", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        await mover(ctx.membro, t.codigo, "A fazer");
        expect(await tipos(t.codigo)).toEqual(["criada"]);
    });

    it("PUT com prazo e responsáveis novos grava prazo e responsaveis com nomes", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        await servidor.chamar("put", `/tarefas/${t.codigo}`, {
            usuario: ctx.membro,
            corpo: { ...corpo({ dataFim: "2026-10-20T12:00:00.000Z", codigosResponsaveis: [lia.codigo] }), status: "pendente" },
        });
        const r = await historico(t.codigo);
        expect(r.corpo.map((e: any) => e.tipo)).toEqual(["criada", "prazo", "responsaveis"]);
        expect(r.corpo[2].dados).toEqual({
            incluidos: [{ codigo: lia.codigo, nome: "Lia" }],
            retirados: [{ codigo: bia.codigo, nome: "Bia" }],
        });
    });

    it("marcar item do checklist e corrigir a conclusão gravam eventos", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo({ checklist: [{ texto: "Item 1" }] }) }))
            .corpo;
        await servidor.chamar("patch", `/tarefas/${t.codigo}/checklist/${t.checklist[0].codigo}`, { usuario: bia, corpo: { feito: true } });
        await mover(lia, t.codigo, "Concluído");
        await servidor.chamar("patch", `/tarefas/${t.codigo}/conclusao`, {
            usuario: lia,
            corpo: { dataConclusao: "2026-10-15T15:00:00.000Z" },
        });
        const r = await historico(t.codigo);
        expect(r.corpo.map((e: any) => e.tipo)).toEqual(["criada", "checklist", "concluida", "conclusao_corrigida"]);
        expect(r.corpo[1].dados).toMatchObject({ acao: "marcado", texto: "Item 1" });
        expect(r.corpo[3].dados.depois).toBe("2026-10-15");
    });

    it("comentar e apagar o comentário gravam comentario com o texto", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        const c = (
            await servidor.chamar("post", `/tarefas/${t.codigo}/comentarios`, { usuario: bia, corpo: { texto: "Feito o rascunho" } })
        ).corpo;
        await servidor.chamar("delete", `/tarefas/${t.codigo}/comentarios/${c.codigo}`, { usuario: bia });
        const r = await historico(t.codigo);
        expect(r.corpo.slice(1).map((e: any) => [e.tipo, e.dados.acao, e.dados.texto])).toEqual([
            ["comentario", "incluido", "Feito o rascunho"],
            ["comentario", "excluido", "Feito o rascunho"],
        ]);
    });

    it("quem não vê a tarefa recebe 404; sem login 401", async () => {
        const t = (await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() })).corpo;
        const fora = comPapel(new Usuario("Fê", "fe@konvex.com.br", true, "x", ctx.senioridade, "usr-fe"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(fora);
        expect((await historico(t.codigo, fora)).status).toBe(404);
        expect((await servidor.chamar("get", `/tarefas/${t.codigo}/historico`)).status).toBe(401);
        expect((await historico("nao-existe")).status).toBe(404);
    });
});
