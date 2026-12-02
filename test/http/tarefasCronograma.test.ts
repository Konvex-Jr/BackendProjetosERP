import Usuario from "../../source/domain/entity/Usuario";
import Projeto from "../../source/domain/entity/Projeto";
import FaseProjeto from "../../source/domain/entity/FaseProjeto";
import { criarContexto, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 33b: fase, pronto quando, horas, dependências e requisitos da tarefa só com o líder e a gestão. */
describe("Campos do cronograma na tarefa", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lider: Usuario;
    let fase: FaseProjeto;
    let requisito: string;

    beforeEach(async () => {
        ctx = await criarContexto();
        lider = comPapel(new Usuario("Lia", "lia@konvex.com.br", true, "x", ctx.senioridade, "usr-lia"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(lider);
        await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Normal", "d", dataInicio, dataFim, undefined, [ctx.membro, lider], "proj-nor", { lider }));
        fase = new FaseProjeto("Descoberta", null, "azul", 0);
        await ctx.factory.criarFaseProjetoRepository().substituir("proj-nor", [fase]);
        [{ codigo: requisito }] = await ctx.factory.criarRequisitoRepository().criarVarios("proj-nor", "RF", ["a"]);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const corpo = (extra: object = {}) => ({
        codigoProjeto: "proj-nor",
        titulo: "Tarefa",
        dataInicio: "2026-11-20T12:00:00.000Z",
        dataFim: "2026-11-27T12:00:00.000Z",
        codigosResponsaveis: [],
        ...extra,
    });
    const criar = (usuario: Usuario, extra: object = {}) => servidor.chamar("post", "/tarefas", { usuario, corpo: corpo(extra) });
    const editar = (usuario: Usuario, codigo: string, extra: object = {}) =>
        servidor.chamar("put", `/tarefas/${codigo}`, { usuario, corpo: corpo(extra) });

    it("membro cria sem campos do cronograma; com qualquer um preenchido, 403 CRONOGRAMA_SO_LIDER", async () => {
        expect((await criar(ctx.membro)).status).toBe(200);
        for (const extra of [{ codigoFase: fase.codigo }, { prontoQuando: "ok" }, { horasEstimadas: 2 }, { requisitos: [requisito] }]) {
            const r = await criar(ctx.membro, extra);
            expect([r.status, r.corpo.codigo]).toEqual([403, "CRONOGRAMA_SO_LIDER"]);
        }
        // Vazio não conta.
        expect((await criar(ctx.membro, { codigoFase: null, prontoQuando: " ", requisitos: [], dependeDe: [] })).status).toBe(200);
    });

    it("membro muda o prazo da própria tarefa, mas não a fase; reenviar os mesmos valores passa", async () => {
        const t = (await criar(lider, { codigoFase: fase.codigo, prontoQuando: "ok", horasEstimadas: 3, requisitos: [requisito] })).corpo;
        // A tarefa é da líder; o membro edita a que ele criou.
        const minha = (await criar(ctx.membro)).corpo;
        expect((await editar(ctx.membro, minha.codigo, { dataFim: "2026-11-28T12:00:00.000Z" })).status).toBe(200);
        const r = await editar(ctx.membro, minha.codigo, { codigoFase: fase.codigo });
        expect([r.status, r.corpo.codigo]).toEqual([403, "CRONOGRAMA_SO_LIDER"]);
        expect((await editar(ctx.membro, minha.codigo, { dependeDe: [t.codigo] })).status).toBe(403);
        expect((await editar(ctx.membro, minha.codigo, { requisitos: [requisito] })).status).toBe(403);
        // 33d: valor que nem poderia mudar dá 403, não o erro de requisito/fase inexistente.
        for (const extra of [{ requisitos: ["nao-existe"] }, { codigoFase: "nao-existe" }]) {
            const r2 = await editar(ctx.membro, minha.codigo, extra);
            expect([r2.status, r2.corpo.codigo]).toEqual([403, "CRONOGRAMA_SO_LIDER"]);
        }
        // Front antigo manda o que já estava: passa.
        expect(
            (await editar(ctx.membro, minha.codigo, { codigoFase: null, prontoQuando: null, horasEstimadas: null, requisitos: [] })).status,
        ).toBe(200);
    });

    it("líder e gestão mudam tudo; pode.cronograma vem certo para cada um", async () => {
        const t = (await criar(ctx.membro)).corpo;
        expect((await editar(lider, t.codigo, { codigoFase: fase.codigo, requisitos: [requisito] })).status).toBe(200);
        expect((await editar(ctx.gerente, t.codigo, { prontoQuando: "Aprovado", horasEstimadas: 4 })).status).toBe(200);
        const pode = async (u: Usuario) =>
            (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-nor", { usuario: u })).corpo.find((x: any) => x.codigo === t.codigo)
                .pode.cronograma;
        expect([await pode(ctx.membro), await pode(lider), await pode(ctx.gerente)]).toEqual([false, true, true]);
    });
});
