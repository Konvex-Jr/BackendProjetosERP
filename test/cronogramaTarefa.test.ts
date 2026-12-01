import CriarTarefa from "../source/useCases/tarefas/CriarTarefa";
import EditarTarefa from "../source/useCases/tarefas/EditarTarefa";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import Projeto from "../source/domain/entity/Projeto";
import Area from "../source/domain/entity/Area";
import FaseProjeto from "../source/domain/entity/FaseProjeto";
import { novoGeral } from "../source/domain/entity/ProjetoGeral";
import { criarContexto, criarProjeto, criarTarefa, dataInicio, dataFim } from "./fixtures";

/** Sessão 33a: várias dependências e campos do cronograma (fase, pronto quando, horas estimadas). */
describe("tarefa no cronograma (33a)", () => {
    async function montar() {
        const ctx = await criarContexto();
        const projeto = await criarProjeto(ctx.factory, ctx.membro);
        const outro = await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Outro", "d", dataInicio, dataFim, undefined, [ctx.membro], "projeto-outro"));
        const a = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-a");
        const b = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-b");
        const deFora = await criarTarefa(ctx.factory, ctx.membro, outro, "t-fora");
        const criar = (extra: object) =>
            new CriarTarefa(ctx.factory).execute({
                codigoProjeto: projeto.codigo,
                titulo: "Nova",
                dataInicio,
                dataFim,
                codigosResponsaveis: [ctx.membro.codigo],
                ...extra,
            });
        const editar = (codigo: string, extra: object = {}) =>
            new EditarTarefa(ctx.factory).execute({
                codigo,
                titulo: "Editada",
                dataInicio,
                dataFim,
                status: StatusTarefa.PENDENTE,
                codigosResponsaveis: [ctx.membro.codigo],
                quem: ctx.membro,
                ...extra,
            });
        return { ...ctx, projeto, outro, a, b, deFora, criar, editar };
    }

    describe("dependências", () => {
        it("cria com várias predecessoras", async () => {
            const { criar, a, b } = await montar();
            const t = await criar({ codigosDependencias: [a.codigo, b.codigo, a.codigo] });
            expect(t.dependeDe).toEqual([a.codigo, b.codigo]);
            expect(JSON.parse(JSON.stringify(t)).dependeDe).toEqual([a.codigo, b.codigo]);
        });

        it("predecessora de outro projeto: DEPENDENCIA_OUTRO_PROJETO", async () => {
            const { criar, deFora } = await montar();
            await expect(criar({ codigosDependencias: [deFora.codigo] })).rejects.toMatchObject({ codigo: "DEPENDENCIA_OUTRO_PROJETO" });
        });

        it("predecessora que não existe: 404", async () => {
            const { criar } = await montar();
            await expect(criar({ codigosDependencias: ["nao-existe"] })).rejects.toMatchObject({ codigoHttp: 404 });
        });

        it("depender de si mesma: DEPENDENCIA_PROPRIA", async () => {
            const { editar, a } = await montar();
            await expect(editar(a.codigo, { codigosDependencias: [a.codigo] })).rejects.toMatchObject({ codigo: "DEPENDENCIA_PROPRIA" });
        });

        it("ciclo com várias arestas: DEPENDENCIA_CIRCULAR com o título de quem fecha o ciclo", async () => {
            const { criar, editar, a, b } = await montar();
            // c depende de b; b depende de a; a passa a depender de c (e de b): ciclo.
            const c = await criar({ titulo: "Fecha o ciclo", codigosDependencias: [b.codigo] });
            await editar(b.codigo, { codigosDependencias: [a.codigo] });
            const erro = await editar(a.codigo, { codigosDependencias: [c.codigo] }).catch((e) => e);
            expect(erro).toMatchObject({ codigo: "DEPENDENCIA_CIRCULAR" });
            expect(erro.message).toContain("Fecha o ciclo");
        });

        it("reenviar a mesma lista não reconfere (dado antigo com predecessora de outro projeto)", async () => {
            const { factory, editar, b, deFora } = await montar();
            const repo = factory.criarTarefaRepository();
            await repo.editar(b.comDependencias([deFora.codigo]));
            const t = await editar(b.codigo, { titulo: "Só o título", codigosDependencias: [deFora.codigo] });
            expect(t.titulo).toBe("Só o título");
            expect(t.dependeDe).toEqual([deFora.codigo]);
        });

        it("lista ausente mantém as dependências", async () => {
            const { editar, a, b } = await montar();
            await editar(b.codigo, { codigosDependencias: [a.codigo] });
            expect((await editar(b.codigo)).dependeDe).toEqual([a.codigo]);
            expect((await editar(b.codigo, { codigosDependencias: [] })).dependeDe).toEqual([]);
        });
    });

    describe("horas e pronto quando", () => {
        it("horas zero: HORAS_INVALIDAS; 12.5 grava", async () => {
            const { criar } = await montar();
            await expect(criar({ horasEstimadas: 0 })).rejects.toMatchObject({ codigo: "HORAS_INVALIDAS" });
            await expect(criar({ horasEstimadas: 1.25 })).rejects.toMatchObject({ codigo: "HORAS_INVALIDAS" });
            await expect(criar({ horasEstimadas: 10000 })).rejects.toMatchObject({ codigo: "HORAS_INVALIDAS" });
            expect((await criar({ horasEstimadas: 12.5 })).horasEstimadas).toBe(12.5);
        });

        it("pronto quando com 301 caracteres: PRONTO_QUANDO_LONGO; vazio vira nulo", async () => {
            const { criar } = await montar();
            await expect(criar({ prontoQuando: "x".repeat(301) })).rejects.toMatchObject({ codigo: "PRONTO_QUANDO_LONGO" });
            expect((await criar({ prontoQuando: "   " })).prontoQuando).toBeNull();
            expect((await criar({ prontoQuando: " Tela aprovada " })).prontoQuando).toBe("Tela aprovada");
        });

        it("editar sem os campos mantém os valores", async () => {
            const { editar, a } = await montar();
            await editar(a.codigo, { horasEstimadas: 4, prontoQuando: "Pronto" });
            const t = await editar(a.codigo);
            expect([t.horasEstimadas, t.prontoQuando]).toEqual([4, "Pronto"]);
            const limpa = await editar(a.codigo, { horasEstimadas: null, prontoQuando: null });
            expect([limpa.horasEstimadas, limpa.prontoQuando]).toEqual([null, null]);
        });
    });

    describe("fase", () => {
        async function comFases() {
            const m = await montar();
            const fases = m.factory.criarFaseProjetoRepository();
            const nossa = new FaseProjeto("Descoberta", "Escopo fechado", "azul", 0, "fase-nossa");
            const alheia = new FaseProjeto("Outra", null, "verde", 0, "fase-alheia");
            await fases.substituir(m.projeto.codigo, [nossa]);
            await fases.substituir(m.outro.codigo, [alheia]);
            return { ...m, nossa, alheia };
        }

        it("fase do projeto grava", async () => {
            const { criar, nossa } = await comFases();
            expect((await criar({ codigoFase: nossa.codigo })).codigoFase).toBe(nossa.codigo);
        });

        it("fase de outro projeto ou inexistente: FASE_INVALIDA", async () => {
            const { criar, editar, a, alheia } = await comFases();
            await expect(criar({ codigoFase: alheia.codigo })).rejects.toMatchObject({ codigo: "FASE_INVALIDA" });
            await expect(editar(a.codigo, { codigoFase: "nao-existe" })).rejects.toMatchObject({ codigo: "FASE_INVALIDA" });
        });

        it("fase que sumiu: FASE_INVALIDA ao escolher; editar sem mudar a fase não reconfere", async () => {
            const { factory, editar, a, nossa, projeto } = await comFases();
            await editar(a.codigo, { codigoFase: nossa.codigo });
            const repo = factory.criarTarefaRepository();
            // Dado antigo: a tarefa ainda aponta para uma fase que não existe mais.
            const lida = (await repo.buscarPorCodigo(a.codigo))!;
            await factory.criarFaseProjetoRepository().substituir(projeto.codigo, []);
            await repo.editar(lida);
            await expect(editar(a.codigo, { codigoFase: nossa.codigo, titulo: "x" })).resolves.toBeDefined();
            await expect(editar(a.codigo, { codigoFase: "outra" })).rejects.toMatchObject({ codigo: "FASE_INVALIDA" });
        });

        it("fase no projeto geral: PROJETO_GERAL_FIXO", async () => {
            const { factory, membro } = await montar();
            const area = new Area("Marketing", null, true, "area-mkt");
            await factory.criarAreaRepository().criar(area);
            const geral = await factory.criarProjetoRepository().criar(novoGeral(area, dataInicio));
            await expect(
                new CriarTarefa(factory).execute({
                    codigoProjeto: geral.codigo,
                    titulo: "No geral",
                    dataInicio,
                    dataFim,
                    codigoFase: "qualquer",
                    criadaPor: membro,
                }),
            ).rejects.toMatchObject({ codigo: "PROJETO_GERAL_FIXO" });
        });
    });

    describe("requisitos (33b)", () => {
        async function comRequisitos() {
            const m = await montar();
            const repo = m.factory.criarRequisitoRepository();
            const [r1, r2] = await repo.criarVarios(m.projeto.codigo, "RF", ["a", "b"]);
            const [fora] = await repo.criarVarios(m.outro.codigo, "RF", ["c"]);
            return { ...m, r1, r2, fora };
        }

        it("cria e edita com requisitos do projeto; ausente mantém, nulo limpa", async () => {
            const { criar, editar, r1, r2 } = await comRequisitos();
            const t = await criar({ requisitos: [r1.codigo, r1.codigo] });
            expect(t.requisitos).toEqual([r1.codigo]);
            expect(JSON.parse(JSON.stringify(t)).requisitos).toEqual([r1.codigo]);
            expect((await editar(t.codigo, { requisitos: [r1.codigo, r2.codigo] })).requisitos).toEqual([r1.codigo, r2.codigo]);
            expect((await editar(t.codigo, { prontoQuando: "ok" })).requisitos).toEqual([r1.codigo, r2.codigo]);
            expect((await editar(t.codigo, { requisitos: [] })).requisitos).toEqual([]);
        });

        it("requisito de outro projeto ou inexistente: 400 REQUISITO_INVALIDO", async () => {
            const { criar, editar, a, fora } = await comRequisitos();
            await expect(criar({ requisitos: [fora.codigo] })).rejects.toMatchObject({ codigo: "REQUISITO_INVALIDO" });
            await expect(editar(a.codigo, { requisitos: ["nao-existe"] })).rejects.toMatchObject({ codigo: "REQUISITO_INVALIDO" });
        });
    });
});
