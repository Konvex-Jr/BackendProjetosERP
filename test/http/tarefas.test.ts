import Usuario from "../../source/domain/entity/Usuario";
import Projeto from "../../source/domain/entity/Projeto";
import { criarContexto, criarTarefa, dataFim, dataInicio } from "../fixtures";
import { hoje as hojeNoFuso } from "../../source/shared/datas";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 8: tarefas pela API (criar, editar, status, responsável, excluir). */
describe("Tarefas pela API", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let colega: Usuario;
    let deFora: Usuario;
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
        colega = comPapel(new Usuario("Bruno", "bruno@konvex.com.br", true, "x", ctx.senioridade, "usr-bruno"), "membro");
        deFora = comPapel(new Usuario("Carla", "carla@konvex.com.br", true, "x", ctx.senioridade, "usr-carla"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(colega);
        await ctx.factory.criarUsuarioRepository().criar(deFora);
        await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Time", "d", dataInicio, dataFim, undefined, [ctx.membro, colega], "proj-time"));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("filtros do painel: responsável, status e projeto; membro vê só o projeto dele", async () => {
        const doColega = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.gerente,
            corpo: corpo({ titulo: "Do colega", codigosResponsaveis: [colega.codigo] }),
        });
        const daAna = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.gerente,
            corpo: corpo({ titulo: "Da Ana", codigosResponsaveis: [ctx.membro.codigo] }),
        });
        const outroProjeto = await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Outro", "d", dataInicio, dataFim, undefined, [deFora], "proj-outro"));
        const alheia = await criarTarefa(ctx.factory, deFora, outroProjeto, "tarefa-alheia");
        const ids = async (q: string, usuario = ctx.gerente) =>
            (await servidor.chamar("get", `/tarefas${q}`, { usuario })).corpo.map((x: any) => x.codigo).sort();
        expect(await ids("")).toEqual([doColega.corpo.codigo, daAna.corpo.codigo, alheia.codigo].sort());
        expect(await ids(`?codigoResponsavel=${colega.codigo}`)).toEqual([doColega.corpo.codigo]);
        expect(await ids("?status=concluida")).toEqual([]);
        expect(await ids("?codigoProjeto=proj-outro")).toEqual([alheia.codigo]);
        // Membro: as tarefas do projeto de que participa; nunca as do projeto do colega de fora.
        expect(await ids("", ctx.membro)).toEqual([doColega.corpo.codigo, daAna.corpo.codigo].sort());
        expect(await ids("", deFora)).toEqual([alheia.codigo]);
    });

    it("sessão 17: iniciativa saiu; o campo no corpo é ignorado no POST e no PUT", async () => {
        const criada = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.gerente,
            corpo: corpo({ codigoIniciativa: "ini-x", iniciativa: { codigo: "ini-x" } }),
        });
        expect(criada.status).toBe(200);
        expect(criada.corpo).not.toHaveProperty("iniciativa");
        const editada = await servidor.chamar("put", `/tarefas/${criada.corpo.codigo}`, {
            usuario: ctx.gerente,
            corpo: { ...corpo(), status: "pendente", codigoIniciativa: "ini-y" },
        });
        expect(editada.status).toBe(200);
        expect(editada.corpo).not.toHaveProperty("iniciativa");
    });

    it("gerente cria, edita, muda status e exclui", async () => {
        const criada = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.gerente,
            corpo: corpo({ codigosResponsaveis: [colega.codigo] }),
        });
        expect(criada.status).toBe(200);
        const codigo = criada.corpo.codigo;

        const editada = await servidor.chamar("put", `/tarefas/${codigo}`, {
            usuario: ctx.gerente,
            corpo: { ...corpo(), titulo: "Requisitos v2", status: "andamento", codigosResponsaveis: [ctx.membro.codigo] },
        });
        expect(editada.status).toBe(200);
        expect(editada.corpo.titulo).toBe("Requisitos v2");
        expect(editada.corpo.responsaveis.map((r: any) => r.codigo)).toEqual([ctx.membro.codigo]);

        const concluida = await servidor.chamar("patch", `/tarefas/${codigo}/status`, {
            usuario: ctx.gerente,
            corpo: { status: "concluida" },
        });
        expect(concluida.status).toBe(200);
        expect(concluida.corpo.dataConclusao).toBeTruthy();

        // Sessão 32b: concluída não vai para a lixeira; reaberta, vai.
        expect((await servidor.chamar("delete", `/tarefas/${codigo}`, { usuario: ctx.gerente })).status).toBe(409);
        await servidor.chamar("patch", `/tarefas/${codigo}/status`, { usuario: ctx.gerente, corpo: { status: "pendente" } });
        expect((await servidor.chamar("delete", `/tarefas/${codigo}`, { usuario: ctx.gerente })).status).toBeLessThan(300);
        expect((await servidor.chamar("get", "/tarefas", { usuario: ctx.gerente })).corpo).toEqual([]);
    });

    it("sessão 33a: prioridade é ignorada e codigoDependencia antigo vira a lista dependeDe", async () => {
        const a = await servidor.chamar("post", "/tarefas", { usuario: ctx.gerente, corpo: corpo({ prioridade: "alta" }) });
        expect(a.status).toBe(200);
        expect(a.corpo.prioridade).toBeUndefined();
        expect(a.corpo.dependeDe).toEqual([]);
        const b = await servidor.chamar("post", "/tarefas", { usuario: ctx.gerente, corpo: corpo({ titulo: "B" }) });
        const editar = (extra: object) =>
            servidor.chamar("put", `/tarefas/${b.corpo.codigo}`, {
                usuario: ctx.gerente,
                corpo: corpo({ titulo: "B", status: "pendente", ...extra }),
            });
        const r = await editar({ prioridade: "P1", codigoDependencia: a.corpo.codigo });
        expect(r.status).toBe(200);
        expect(r.corpo.prioridade).toBeUndefined();
        expect(r.corpo.dependeDe).toEqual([a.corpo.codigo]);
        // Front antigo em cache manda codigoDependencia nulo ao ler a lista nova: mantém as predecessoras.
        expect((await editar({ codigoDependencia: null })).corpo.dependeDe).toEqual([a.corpo.codigo]);
        expect((await editar({})).corpo.dependeDe).toEqual([a.corpo.codigo]);
        // dependeDe vale mais que o campo antigo; lista vazia ou nula limpa.
        expect((await editar({ dependeDe: [], codigoDependencia: a.corpo.codigo })).corpo.dependeDe).toEqual([]);
        expect((await editar({ codigoDependencia: a.corpo.codigo })).corpo.dependeDe).toEqual([a.corpo.codigo]);
        expect((await editar({ dependeDe: null })).corpo.dependeDe).toEqual([]);
        const invalida = await editar({ dependeDe: "x" });
        expect(invalida.status).toBe(400);
        expect(invalida.corpo.codigo).toBe("DEPENDENCIAS_INVALIDAS");
        const horas = await editar({ horasEstimadas: "muito" });
        expect(horas.status).toBe(400);
        expect(horas.corpo.codigo).toBe("HORAS_INVALIDAS");
    });

    it("situação inválida dá 400 com mensagem clara (não 500)", async () => {
        const criada = await servidor.chamar("post", "/tarefas", { usuario: ctx.gerente, corpo: corpo() });
        const s = await servidor.chamar("patch", `/tarefas/${criada.corpo.codigo}/status`, {
            usuario: ctx.gerente,
            corpo: { status: "feita" },
        });
        expect(s.status).toBe(400);
        expect(s.corpo.message).toContain("Situação inválida");
    });

    it("responsável precisa estar na equipe do projeto", async () => {
        const r = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.gerente,
            corpo: corpo({ codigosResponsaveis: [deFora.codigo] }),
        });
        expect(r.status).toBe(400);
        expect(r.corpo.message).toContain("Carla");
    });

    it("membro cria no próprio projeto com responsável da equipe (32a)", async () => {
        const r = await servidor.chamar("post", "/tarefas", {
            usuario: ctx.membro,
            corpo: corpo({ codigosResponsaveis: [colega.codigo] }),
        });
        expect(r.status).toBe(200);
        expect(r.corpo.responsaveis.map((x: any) => x.codigo)).toEqual([colega.codigo]);
    });

    it("membro não cria em projeto de que não participa", async () => {
        const r = await servidor.chamar("post", "/tarefas", { usuario: deFora, corpo: corpo() });
        expect(r.status).toBe(403);
    });

    it("membro só altera as próprias tarefas", async () => {
        const projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
        await criarTarefa(ctx.factory, colega, projeto);
        const status = await servidor.chamar("patch", "/tarefas/tarefa-teste/status", {
            usuario: ctx.membro,
            corpo: { status: "andamento" },
        });
        expect(status.status).toBe(403);
        expect(
            (await servidor.chamar("patch", "/tarefas/tarefa-teste/status", { usuario: colega, corpo: { status: "andamento" } })).status,
        ).toBe(200);
    });

    describe("colunas do quadro", () => {
        const coluna = async (nome: string) =>
            (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!.colunas.find((c) => c.nome === nome)!;
        const mover = (usuario: Usuario, codigo: string, codigoColuna: unknown) =>
            servidor.chamar("patch", `/tarefas/${codigo}/coluna`, { usuario, corpo: { codigoColuna } });
        let projeto: Projeto;

        beforeEach(async () => {
            projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
            await criarTarefa(ctx.factory, colega, projeto);
        });

        it("responsável move a própria tarefa; participante que não é responsável, 403", async () => {
            const revisando = await coluna("Fazendo");
            const feita = await mover(colega, "tarefa-teste", revisando.codigo);
            expect(feita.status).toBe(200);
            expect(feita.corpo.coluna).toMatchObject({ nome: "Fazendo", cor: "azul" });
            expect(feita.corpo.status).toBe("andamento");
            // Outra coluna (na mesma, desde a 32a, é só reordenar, e toda a equipe pode).
            const negado = await mover(ctx.membro, "tarefa-teste", (await coluna("A fazer")).codigo);
            expect(negado.status).toBe(403);
            expect(negado.corpo.message).toBe("Só o responsável pela tarefa, o líder do projeto e a gestão podem mover a tarefa.");
        });

        it("líder e gestão movem tarefa de outro", async () => {
            await servidor.chamar("put", "/projetos/proj-time/lider", {
                usuario: ctx.gerente,
                corpo: { codigoUsuario: ctx.membro.codigo },
            });
            const concluido = await coluna("Concluído");
            const r = await mover(ctx.membro, "tarefa-teste", concluido.codigo);
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("concluida");
            expect(r.corpo.concluidaPor.codigo).toBe(ctx.membro.codigo);
        });

        it("coluna inexistente ou ausente: 400 COLUNA_DE_OUTRO_PROJETO", async () => {
            const r = await mover(colega, "tarefa-teste", "excluida");
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("COLUNA_DE_OUTRO_PROJETO");
            expect((await mover(colega, "tarefa-teste", undefined)).status).toBe(400);
        });

        it("GET /tarefas traz a coluna e não repete projeto.colunas", async () => {
            const lista = (await servidor.chamar("get", "/tarefas", { usuario: ctx.gerente })).corpo;
            const deProjeto = lista.find((t: any) => t.codigo === "tarefa-teste");
            expect(deProjeto.coluna).toMatchObject({ nome: "A fazer", cor: "cinza" });
            expect(deProjeto.projeto.colunas).toBeUndefined();
        });

        it("tarefa de sigiloso sem acesso: 404 no PATCH /coluna", async () => {
            const sig = await ctx.factory
                .criarProjetoRepository()
                .criar(new Projeto("Sigiloso", "d", dataInicio, dataFim, undefined, [ctx.membro], "proj-sig", {}));
            await criarTarefa(ctx.factory, ctx.membro, sig, "tarefa-sig");
            const r = await mover(deFora, "tarefa-sig", sig.colunas[1].codigo);
            expect(r.status).toBe(404);
        });
    });
    describe("sessão 24b: quem criou edita e exclui a própria tarefa", () => {
        const criarPor = async (usuario: Usuario, extra: object = {}) =>
            (await servidor.chamar("post", "/tarefas", { usuario, corpo: corpo({ prioridade: "P3", ...extra }) })).corpo;
        const editar = (usuario: Usuario, tarefa: any, extra: object = {}) =>
            servidor.chamar("put", `/tarefas/${tarefa.codigo}`, {
                usuario,
                corpo: {
                    titulo: tarefa.titulo,
                    dataInicio: "2026-10-12T12:00:00.000Z",
                    dataFim: "2026-10-16T12:00:00.000Z",
                    status: tarefa.status,
                    ...extra,
                },
            });

        it("criador não muda o pronto quando (33b: cronograma só do líder e da gestão; a prioridade saiu na 33a)", async () => {
            const t = await criarPor(colega);
            const r = await editar(colega, t, { prontoQuando: "Tela aprovada", codigosResponsaveis: [colega.codigo] });
            expect([r.status, r.corpo.codigo]).toEqual([403, "CRONOGRAMA_SO_LIDER"]);
            const ok = await editar(colega, t, { titulo: "Outro", codigosResponsaveis: [colega.codigo] });
            expect(ok.status).toBe(200);
            expect(ok.corpo.prioridade).toBeUndefined();
        });

        it("criador troca os responsáveis (32a: quem edita organiza)", async () => {
            const t = await criarPor(colega);
            const r = await editar(colega, t, { codigosResponsaveis: [ctx.membro.codigo] });
            expect(r.status).toBe(200);
            expect(r.corpo.responsaveis.map((x: any) => x.codigo)).toEqual([ctx.membro.codigo]);
        });

        it("criador que não aprova pede a conclusão pelo PUT: a tarefa vai para Em análise (32a)", async () => {
            const t = await criarPor(colega);
            // A gestão passa a tarefa para outra pessoa; o criador deixa de ser responsável.
            await editar(ctx.gerente, t, { codigosResponsaveis: [ctx.membro.codigo] });
            const r = await editar(colega, t, { status: "concluida" });
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("analise");
            expect(r.corpo.dataConclusao).toBeNull();
        });

        it("criador exclui a própria tarefa; outro participante não exclui a alheia", async () => {
            const t = await criarPor(colega);
            expect((await servidor.chamar("delete", `/tarefas/${t.codigo}`, { usuario: ctx.membro })).status).toBe(403);
            expect((await servidor.chamar("delete", `/tarefas/${t.codigo}`, { usuario: colega })).status).toBe(200);
        });

        it("criador que saiu da equipe: PUT 403", async () => {
            const t = await criarPor(colega);
            const projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
            const part = projeto.participacaoAtivaDe(colega.codigo)!;
            await servidor.chamar("post", `/projetos/proj-time/membros/${part.codigo}/encerrar`, { usuario: ctx.gerente, corpo: {} });
            expect((await editar(colega, t, { titulo: "Outro" })).status).toBe(403);
        });
    });

    describe("sessão 24b: corrigir a data de conclusão", () => {
        const hojeIso = () => hojeNoFuso().toISOString().slice(0, 10);
        const concluida = async () => {
            const projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
            await criarTarefa(ctx.factory, colega, projeto, "tarefa-feita");
            // Sessão 32a: o responsável pede, a gestão aprova (quem concluiu passa a ser quem aprovou).
            await servidor.chamar("patch", "/tarefas/tarefa-feita/status", { usuario: colega, corpo: { status: "concluida" } });
            await servidor.chamar("patch", "/tarefas/tarefa-feita/status", { usuario: ctx.gerente, corpo: { status: "concluida" } });
            return "tarefa-feita";
        };
        const corrigir = (usuario: Usuario, codigo: string, dataConclusao?: unknown) =>
            servidor.chamar("patch", `/tarefas/${codigo}/conclusao`, { usuario, corpo: { dataConclusao } });

        it("responsável corrige; outro participante, 403", async () => {
            const codigo = await concluida();
            const r = await corrigir(colega, codigo, "2026-11-12");
            expect(r.status).toBe(200);
            expect(r.corpo.dataConclusao.slice(0, 10)).toBe("2026-11-12");
            expect(r.corpo.concluidaPor.codigo).toBe(ctx.gerente.codigo);
            expect((await corrigir(ctx.membro, codigo, "2026-11-12")).status).toBe(403);
            expect((await corrigir(ctx.gerente, codigo, "2026-11-13")).status).toBe(200);
        });

        it("data da tela com horário no dia de hoje não é futura", async () => {
            const codigo = await concluida();
            const r = await corrigir(colega, codigo, `${hojeIso()}T15:00:00.000Z`);
            expect(r.status).toBe(200);
            expect(r.corpo.dataConclusao.slice(0, 10)).toBe(hojeIso());
        });

        it("amanhã: 400 DATA_CONCLUSAO_FUTURA", async () => {
            const codigo = await concluida();
            const amanha = new Date(hojeNoFuso().getTime() + 86_400_000).toISOString().slice(0, 10);
            const r = await corrigir(colega, codigo, amanha);
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("DATA_CONCLUSAO_FUTURA");
        });

        it("PUT do gerente com dataConclusao de amanhã: 400 DATA_CONCLUSAO_FUTURA", async () => {
            const codigo = await concluida();
            const amanha = new Date(hojeNoFuso().getTime() + 86_400_000).toISOString().slice(0, 10);
            const r = await servidor.chamar("put", `/tarefas/${codigo}`, {
                usuario: ctx.gerente,
                corpo: {
                    titulo: "Tarefa de Teste",
                    dataInicio: "2026-10-12T12:00:00.000Z",
                    dataFim: "2026-10-30T12:00:00.000Z",
                    prioridade: "P2",
                    status: "concluida",
                    dataConclusao: amanha,
                    codigosResponsaveis: [colega.codigo],
                },
            });
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("DATA_CONCLUSAO_FUTURA");
        });

        it("sem dataConclusao: 400 citando o campo", async () => {
            const codigo = await concluida();
            const r = await corrigir(colega, codigo, undefined);
            expect(r.status).toBe(400);
            expect(r.corpo.message).toContain("dataConclusao");
        });

        it("tarefa pendente: 400 TAREFA_NAO_CONCLUIDA", async () => {
            const projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
            await criarTarefa(ctx.factory, colega, projeto, "tarefa-aberta");
            const r = await corrigir(colega, "tarefa-aberta", "2026-11-12");
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("TAREFA_NAO_CONCLUIDA");
        });

        it("PUT do editor grava a data se segue concluída e a zera se reabre", async () => {
            const codigo = await concluida();
            const corpoPut = (extra: object) => ({
                titulo: "Tarefa de Teste",
                dataInicio: "2026-10-12T12:00:00.000Z",
                dataFim: "2026-10-30T12:00:00.000Z",
                prioridade: "P2",
                ...extra,
            });
            const mantem = await servidor.chamar("put", `/tarefas/${codigo}`, {
                usuario: ctx.gerente,
                corpo: corpoPut({ status: "concluida", dataConclusao: "2026-11-10T12:00:00.000Z", codigosResponsaveis: [colega.codigo] }),
            });
            expect(mantem.status).toBe(200);
            expect(mantem.corpo.dataConclusao.slice(0, 10)).toBe("2026-11-10");
            const reabre = await servidor.chamar("put", `/tarefas/${codigo}`, {
                usuario: ctx.gerente,
                corpo: corpoPut({ status: "andamento", dataConclusao: "2026-11-10T12:00:00.000Z", codigosResponsaveis: [colega.codigo] }),
            });
            expect(reabre.status).toBe(200);
            expect(reabre.corpo.dataConclusao).toBeNull();
        });
    });

    describe("sessão 24b: tarefa concluída antes do início", () => {
        const futuro = (extra: object = {}) => ({
            titulo: "Começa só depois",
            dataInicio: "2099-01-10T12:00:00.000Z",
            dataFim: "2099-01-20T12:00:00.000Z",
            prioridade: "P2",
            codigosResponsaveis: [colega.codigo],
            ...extra,
        });
        const criar = async () => {
            const r = await servidor.chamar("post", "/tarefas", { usuario: ctx.gerente, corpo: corpo(futuro()) });
            expect(r.status).toBe(200);
            return r.corpo.codigo as string;
        };

        it("PUT que muda só as horas, com a mesma data de conclusão, dá 200", async () => {
            const codigo = await criar();
            const concluida = await servidor.chamar("patch", `/tarefas/${codigo}/status`, {
                usuario: ctx.gerente,
                corpo: { status: "concluida" },
            });
            expect(concluida.status).toBe(200);
            const r = await servidor.chamar("put", `/tarefas/${codigo}`, {
                usuario: ctx.gerente,
                corpo: futuro({ horasEstimadas: 3, status: "concluida", dataConclusao: concluida.corpo.dataConclusao }),
            });
            expect(r.status).toBe(200);
            expect(r.corpo.horasEstimadas).toBe(3);
            expect(r.corpo.dataConclusao).toBe(concluida.corpo.dataConclusao);
        });

        it("PUT que conclui a tarefa pendente junto com outra mudança dá 200", async () => {
            const codigo = await criar();
            const r = await servidor.chamar("put", `/tarefas/${codigo}`, {
                usuario: ctx.gerente,
                corpo: futuro({ horasEstimadas: 3, status: "concluida", dataConclusao: hojeNoFuso().toISOString() }),
            });
            expect(r.status).toBe(200);
            expect(r.corpo.status).toBe("concluida");
            expect(r.corpo.horasEstimadas).toBe(3);
        });
    });

    describe("sessão 24b: checklist", () => {
        const criarComItens = async () =>
            (
                await servidor.chamar("post", "/tarefas", {
                    usuario: ctx.gerente,
                    corpo: corpo({
                        codigosResponsaveis: [ctx.membro.codigo],
                        checklist: [
                            { texto: "Primeiro", feito: true, codigoResponsavel: ctx.membro.codigo },
                            { texto: "Segundo", feito: false },
                        ],
                    }),
                })
            ).corpo;
        const marcar = (usuario: Usuario, tarefa: string, item: string, feito: unknown = true) =>
            servidor.chamar("patch", `/tarefas/${tarefa}/checklist/${item}`, { usuario, corpo: { feito } });

        it("POST aceita checklist com responsável e devolve o responsável no item", async () => {
            const t = await criarComItens();
            expect(t.checklist.map((i: any) => i.texto)).toEqual(["Primeiro", "Segundo"]);
            expect(t.checklist[0].feito).toBe(true);
            expect(t.checklist[0].responsavel.codigo).toBe(ctx.membro.codigo);
            expect(t.checklist[1].responsavel).toBeNull();
        });

        it("responsável do item fora da tarefa: 400 RESPONSAVEL_ITEM_FORA_DA_TAREFA", async () => {
            const r = await servidor.chamar("post", "/tarefas", {
                usuario: ctx.gerente,
                corpo: corpo({
                    codigosResponsaveis: [ctx.membro.codigo],
                    checklist: [{ texto: "A", feito: false, codigoResponsavel: colega.codigo }],
                }),
            });
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("RESPONSAVEL_ITEM_FORA_DA_TAREFA");
        });

        it("codigoResponsavel que não é código de pessoa: 400, nunca 500", async () => {
            const r = await servidor.chamar("post", "/tarefas", {
                usuario: ctx.gerente,
                corpo: corpo({ codigosResponsaveis: [ctx.membro.codigo], checklist: [{ texto: "A", codigoResponsavel: "lixo" }] }),
            });
            expect(r.status).toBe(400);
            expect(r.corpo.message).toContain("codigoResponsavel");
        });

        it("responsável participante marca e desmarca; vale o banco", async () => {
            const t = await criarComItens();
            const r = await marcar(ctx.membro, t.codigo, t.checklist[1].codigo, true);
            expect(r.status).toBe(200);
            expect(r.corpo.checklist[1].feito).toBe(true);
            const volta = await marcar(ctx.membro, t.codigo, t.checklist[1].codigo, false);
            expect(volta.corpo.checklist[1].feito).toBe(false);
        });

        it("participante que não é responsável nem criador: 403; gerente marca", async () => {
            const t = await criarComItens();
            expect((await marcar(colega, t.codigo, t.checklist[1].codigo)).status).toBe(403);
            expect((await marcar(ctx.gerente, t.codigo, t.checklist[1].codigo)).status).toBe(200);
        });

        it("item de outra tarefa ou código que não é UUID: 404; feito que não é booleano: 400", async () => {
            const t = await criarComItens();
            expect((await marcar(ctx.membro, t.codigo, "nao-existe")).status).toBe(404);
            const r = await marcar(ctx.membro, t.codigo, t.checklist[1].codigo, "sim");
            expect(r.status).toBe(400);
            expect(r.corpo.message).toContain("feito");
        });

        it("PUT com a janela antiga não desfaz a marcação feita por outra pessoa", async () => {
            const t = await criarComItens();
            await marcar(ctx.membro, t.codigo, t.checklist[1].codigo, true);
            const r = await servidor.chamar("put", `/tarefas/${t.codigo}`, {
                usuario: ctx.gerente,
                corpo: {
                    titulo: t.titulo,
                    dataInicio: "2026-10-12T12:00:00.000Z",
                    dataFim: "2026-10-16T12:00:00.000Z",
                    status: t.status,
                    codigosResponsaveis: [ctx.membro.codigo],
                    checklist: t.checklist.map((i: any) => ({
                        codigo: i.codigo,
                        texto: i.texto,
                        feito: false,
                        codigoResponsavel: i.responsavel?.codigo ?? null,
                    })),
                },
            });
            expect(r.status).toBe(200);
            expect(r.corpo.checklist.map((i: any) => i.feito)).toEqual([true, true]);
        });

        it("tirar o responsável da tarefa deixa os itens dele sem responsável, sem 400", async () => {
            const t = await criarComItens();
            const r = await servidor.chamar("put", `/tarefas/${t.codigo}`, {
                usuario: ctx.gerente,
                corpo: {
                    titulo: t.titulo,
                    dataInicio: "2026-10-12T12:00:00.000Z",
                    dataFim: "2026-10-16T12:00:00.000Z",
                    status: t.status,
                    codigosResponsaveis: [colega.codigo],
                    checklist: t.checklist.map((i: any) => ({
                        codigo: i.codigo,
                        texto: i.texto,
                        feito: i.feito,
                        codigoResponsavel: i.responsavel?.codigo ?? null,
                    })),
                },
            });
            expect(r.status).toBe(200);
            expect(r.corpo.checklist.map((i: any) => i.responsavel)).toEqual([null, null]);
        });
    });
});
