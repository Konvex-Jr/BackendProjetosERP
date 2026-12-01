import Usuario from "../../source/domain/entity/Usuario";
import Projeto from "../../source/domain/entity/Projeto";
import { criarContexto, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 32a: criar com responsáveis, `pode` nas respostas, mover com posição e aprovação. */
describe("Tarefas pela API (sessão 32a)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lia: Usuario;
    let bia: Usuario;
    const corpo = (extra: object = {}) => ({
        codigoProjeto: "proj-time",
        titulo: "Levantar requisitos",
        dataInicio: "2026-10-12T12:00:00.000Z",
        dataFim: "2026-10-16T12:00:00.000Z",
        prioridade: "P2",
        ...extra,
    });

    beforeEach(async () => {
        ctx = await criarContexto();
        lia = comPapel(new Usuario("Lia", "lia@konvex.com.br", true, "x", ctx.senioridade, "usr-lia"), "membro");
        bia = comPapel(new Usuario("Bia", "bia@konvex.com.br", true, "x", ctx.senioridade, "usr-bia"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(lia);
        await ctx.factory.criarUsuarioRepository().criar(bia);
        await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Time", "d", dataInicio, dataFim, undefined, [ctx.membro, lia, bia], "proj-time", { lider: lia }));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("membro cria com outro membro como responsável; responsável de fora da equipe segue 400", async () => {
        const r = await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo({ codigosResponsaveis: [bia.codigo] }) });
        expect(r.status).toBe(200);
        expect(r.corpo.responsaveis.map((x: any) => x.codigo)).toEqual([bia.codigo]);
        const fora = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.membro,
            corpo: corpo({ codigosResponsaveis: [ctx.gerente.codigo] }),
        });
        expect(fora.status).toBe(400);
        expect(fora.corpo.codigo).toBe("RESPONSAVEL_FORA_DO_PROJETO");
        const semNinguem = await servidor.chamar("post", "/tarefas", { usuario: ctx.membro, corpo: corpo() });
        expect(semNinguem.corpo.responsaveis.map((x: any) => x.codigo)).toEqual([ctx.membro.codigo]);
    });

    it("resposta e lista trazem `pode` de cada tarefa", async () => {
        const criada = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.membro,
            corpo: corpo({ codigosResponsaveis: [bia.codigo] }),
        });
        expect(criada.corpo.pode).toEqual({
            cronograma: false,
            editar: true,
            mudarStatus: true,
            reordenar: true,
            aprovar: false,
            concluiDireto: false,
            retirar: false,
            comentar: true,
        });
        const daBia = (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-time", { usuario: bia })).corpo[0];
        expect(daBia.pode).toMatchObject({ editar: false, mudarStatus: true, aprovar: false });
        const daLia = (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-time", { usuario: lia })).corpo[0];
        expect(daLia.pode).toMatchObject({ editar: true, aprovar: true, concluiDireto: true });
    });

    describe("quadro: mover, pedir revisão, aprovar e devolver", () => {
        let col: Record<string, string>;
        const mover = (usuario: Usuario, codigo: string, coluna: string, antesDe: string | null = null) =>
            servidor.chamar("patch", `/tarefas/${codigo}/coluna`, { usuario, corpo: { codigoColuna: col[coluna], antesDe } });
        const criar = async (titulo: string, responsavel: Usuario, autor: Usuario = ctx.membro) =>
            (
                await servidor.chamar("post", "/tarefas", {
                    usuario: autor,
                    corpo: corpo({ titulo, codigosResponsaveis: [responsavel.codigo] }),
                })
            ).corpo.codigo as string;
        const avisos = async (u: Usuario) =>
            (await servidor.chamar("get", "/avisos", { usuario: u })).corpo.novidades.map((a: any) => a.tipo) as string[];
        const ordem = async (coluna: string) =>
            (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-time", { usuario: lia })).corpo
                .filter((t: any) => t.coluna.codigo === col[coluna])
                .map((t: any) => t.titulo);

        beforeEach(async () => {
            const projeto = (await servidor.chamar("get", "/projetos/proj-time", { usuario: lia })).corpo;
            col = Object.fromEntries(projeto.colunas.map((c: any) => [c.papel === "meio" ? c.nome : c.papel, c.codigo]));
        });

        it("membro solta em Concluído: cai em Em análise e o líder é avisado", async () => {
            const t = await criar("Do membro", ctx.membro);
            const r = await mover(ctx.membro, t, "concluida");
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("analise");
            expect(r.corpo.coluna.codigo).toBe(col.analise);
            expect(r.corpo.dataConclusao).toBeNull();
            expect(await avisos(lia)).toContain("tarefa_para_aprovar");
        });

        it("PATCH /status concluida de quem não aprova também vai para análise", async () => {
            const t = await criar("Pelo status", ctx.membro);
            const r = await servidor.chamar("patch", `/tarefas/${t}/status`, { usuario: ctx.membro, corpo: { status: "concluida" } });
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("analise");
        });

        it("líder aprova (análise → concluída): grava a conclusão e avisa o responsável; membro não aprova", async () => {
            const t = await criar("Para aprovar", ctx.membro);
            await mover(ctx.membro, t, "concluida");
            expect((await mover(bia, t, "concluida")).status).toBe(403);
            expect((await mover(ctx.membro, t, "concluida")).status).toBe(403);
            const r = await mover(lia, t, "concluida");
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("concluida");
            expect(r.corpo.dataConclusao).toBeTruthy();
            expect(r.corpo.concluidaPor.codigo).toBe(lia.codigo);
            expect(await avisos(ctx.membro)).toContain("tarefa_aprovada");
        });

        it("líder devolve (análise → coluna comum) e avisa; o responsável também retira o próprio pedido", async () => {
            const t = await criar("Para devolver", ctx.membro);
            await mover(ctx.membro, t, "concluida");
            const r = await mover(lia, t, "Fazendo");
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("andamento");
            expect(await avisos(ctx.membro)).toContain("tarefa_devolvida");
            await mover(ctx.membro, t, "analise");
            const retirada = await mover(ctx.membro, t, "entrada");
            expect(retirada.status).toBe(200);
            expect(retirada.corpo.status).toBe("pendente");
        });

        it("líder conclui a do membro direto; a própria vai para análise e o gerente aprova", async () => {
            const doMembro = await criar("Direto", ctx.membro);
            expect((await mover(lia, doMembro, "concluida")).corpo.status).toBe("concluida");
            const daLia = await criar("Da Lia", lia, lia);
            expect((await mover(lia, daLia, "concluida")).corpo.status).toBe("analise");
            expect((await mover(lia, daLia, "concluida")).status).toBe(403);
            expect((await mover(ctx.gerente, daLia, "concluida")).corpo.status).toBe("concluida");
        });

        it("quem só edita (criador fora da responsabilidade) não tira do Em análise; o responsável retira", async () => {
            const t = await criar("Do criador", bia, ctx.membro);
            await mover(bia, t, "concluida");
            const doCriador = await mover(ctx.membro, t, "Fazendo");
            expect(doCriador.status).toBe(403);
            const tarefa = (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-time", { usuario: ctx.membro })).corpo.find(
                (x: any) => x.codigo === t,
            );
            expect(tarefa.pode).toMatchObject({ editar: true, retirar: false, aprovar: false });
            expect((await mover(bia, t, "Fazendo")).corpo.status).toBe("andamento");
        });

        it("PATCH /status com o status que a tarefa já tem não muda a posição", async () => {
            const primeira = await criar("Primeira", ctx.membro);
            await criar("Segunda", ctx.membro);
            const antes = await ordem("entrada");
            const r = await servidor.chamar("patch", `/tarefas/${primeira}/status`, { usuario: ctx.membro, corpo: { status: "pendente" } });
            expect(r.status).toBe(200);
            expect(await ordem("entrada")).toEqual(antes);
        });

        it("reabrir concluída: só quem aprova", async () => {
            const t = await criar("Reabrir", ctx.membro);
            await mover(lia, t, "concluida");
            expect((await mover(ctx.membro, t, "Fazendo")).status).toBe(403);
            expect((await mover(lia, t, "Fazendo")).corpo.status).toBe("andamento");
        });

        it("reordenar na mesma coluna com antesDe; a ordem fica gravada", async () => {
            const a = await criar("A", ctx.membro);
            const b = await criar("B", ctx.membro);
            const c = await criar("C", ctx.membro);
            expect(await ordem("entrada")).toEqual(["A", "B", "C"]);
            expect((await mover(bia, c, "entrada", a)).status).toBe(200);
            expect(await ordem("entrada")).toEqual(["C", "A", "B"]);
            expect((await mover(bia, a, "entrada", null)).status).toBe(200);
            expect(await ordem("entrada")).toEqual(["C", "B", "A"]);
            expect(b).toBeTruthy();
        });

        it("antesDe que não está na coluna de destino: 409 QUADRO_MUDOU", async () => {
            const a = await criar("A", ctx.membro);
            const b = await criar("B", ctx.membro);
            await mover(ctx.membro, b, "Fazendo");
            const r = await mover(ctx.membro, a, "entrada", b);
            expect(r.status).toBe(409);
            expect(r.corpo.codigo).toBe("QUADRO_MUDOU");
        });

        it("trocar de coluna comum: entra no fim da coluna de destino", async () => {
            const a = await criar("A", ctx.membro);
            const b = await criar("B", ctx.membro);
            await mover(ctx.membro, a, "Fazendo");
            await mover(ctx.membro, b, "Fazendo");
            expect(await ordem("Fazendo")).toEqual(["A", "B"]);
        });

        it("PUT pedindo concluída por quem não aprova vira análise; por quem aprova, concluída", async () => {
            const t = await criar("Pelo PUT", ctx.membro);
            const editar = (u: Usuario) =>
                servidor.chamar("put", `/tarefas/${t}`, {
                    usuario: u,
                    corpo: { ...corpo(), status: "concluida", codigosResponsaveis: [ctx.membro.codigo] },
                });
            expect((await editar(ctx.membro)).corpo.status).toBe("analise");
            expect((await editar(lia)).corpo.status).toBe("concluida");
        });
    });

    it("tarefa em análise não conta na ocupação da semana e conta como aberta no progresso", async () => {
        const hoje = new Date();
        const iso = (d: Date) => d.toISOString();
        const t = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.membro,
            corpo: corpo({ dataInicio: iso(hoje), dataFim: iso(hoje), codigosResponsaveis: [ctx.membro.codigo] }),
        });
        const abertas = async () =>
            (await servidor.chamar("get", "/ocupacao", { usuario: ctx.membro })).corpo.find(
                (p: any) => p.codigoUsuario === ctx.membro.codigo,
            ).abertas;
        expect(await abertas()).toBeGreaterThan(0);
        await servidor.chamar("patch", `/tarefas/${t.corpo.codigo}/status`, { usuario: ctx.membro, corpo: { status: "concluida" } });
        expect(await abertas()).toBe(0);
        const cartao = (await servidor.chamar("get", "/projetos", { usuario: ctx.membro })).corpo.find(
            (p: any) => p.codigo === "proj-time",
        );
        expect(cartao.progresso).toBe(0);
        const lista = await servidor.chamar("get", "/tarefas?status=analise&codigoProjeto=proj-time", { usuario: lia });
        expect(lista.corpo.map((x: any) => x.codigo)).toEqual([t.corpo.codigo]);
    });
});
