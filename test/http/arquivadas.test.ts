import Projeto from "../../source/domain/entity/Projeto";
import Tarefa from "../../source/domain/entity/Tarefa";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import PrioridadeTarefa from "../../source/domain/enum/PrioridadeTarefa";
import { hoje } from "../../source/shared/datas";
import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

const DIA = 86_400_000;

/** Sessão 32b: GET /tarefas esconde as arquivadas (concluídas há mais de 14 dias) sem `arquivadas=incluir`. */
describe("Tarefas arquivadas (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    const dia = hoje();

    beforeEach(async () => {
        ctx = await criarContexto();
        const projeto = await ctx.factory
            .criarProjetoRepository()
            .criar(
                new Projeto(
                    "Time",
                    "d",
                    new Date(dia.getTime() - 60 * DIA),
                    new Date(dia.getTime() + 60 * DIA),
                    undefined,
                    [ctx.membro],
                    "proj-arq",
                ),
            );
        const concluida = projeto.colunas.find((c) => c.papel === "concluida")!;
        const nova = (titulo: string, codigo: string, diasAtras: number | null) =>
            ctx.factory
                .criarTarefaRepository()
                .criar(
                    new Tarefa(
                        projeto,
                        titulo,
                        new Date(dia.getTime() - 40 * DIA),
                        new Date(dia.getTime() - 30 * DIA),
                        diasAtras === null ? StatusTarefa.PENDENTE : StatusTarefa.CONCLUIDA,
                        PrioridadeTarefa.P2,
                        null,
                        diasAtras === null ? null : new Date(dia.getTime() - diasAtras * DIA),
                        null,
                        [ctx.membro],
                        [],
                        codigo,
                        null,
                        null,
                        diasAtras === null ? null : concluida,
                    ),
                );
        await nova("Antiga", "t-antiga", 20);
        await nova("Recente", "t-recente", 3);
        await nova("Aberta", "t-aberta", null);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const codigos = async (url: string) =>
        ((await servidor.chamar("get", url, { usuario: ctx.membro })).corpo as any[]).map((t) => t.codigo).sort();

    it("por padrão, projeto e minhas tarefas não trazem a arquivada", async () => {
        expect(await codigos("/tarefas?codigoProjeto=proj-arq")).toEqual(["t-aberta", "t-recente"]);
        expect(await codigos("/tarefas?minhas=true")).toEqual(["t-aberta", "t-recente"]);
    });

    it("arquivadas=incluir traz todas", async () => {
        expect(await codigos("/tarefas?codigoProjeto=proj-arq&arquivadas=incluir")).toEqual(["t-aberta", "t-antiga", "t-recente"]);
        expect(await codigos("/tarefas?minhas=true&arquivadas=incluir")).toEqual(["t-aberta", "t-antiga", "t-recente"]);
    });

    it("a arquivada continua no histórico e nas rotas dela", async () => {
        expect((await servidor.chamar("get", "/tarefas/t-antiga/historico", { usuario: ctx.membro })).status).toBe(200);
        expect((await servidor.chamar("get", "/tarefas/t-antiga/comentarios", { usuario: ctx.membro })).status).toBe(200);
    });
});
