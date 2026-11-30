import Projeto from "../source/domain/entity/Projeto";
import Tarefa from "../source/domain/entity/Tarefa";
import StatusProjeto from "../source/domain/enum/StatusProjeto";
import PrioridadeTarefa from "../source/domain/enum/PrioridadeTarefa";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import EnfileirarPrazos from "../source/useCases/avisos/EnfileirarPrazos";
import { criarContexto, criarProjeto } from "./fixtures";

const HOJE = new Date("2026-10-20T00:00:00.000Z");
const dia = (n: number) => new Date(HOJE.getTime() + n * 86_400_000);

async function cenario() {
    const ctx = await criarContexto();
    const projeto = await criarProjeto(ctx.factory, ctx.membro);
    const repo = ctx.factory.criarTarefaRepository();
    const nova = (codigo: string, fim: Date, status = StatusTarefa.PENDENTE, noProjeto = projeto) =>
        repo.criar(
            new Tarefa(
                noProjeto,
                "T " + codigo,
                dia(-10),
                fim,
                status,
                PrioridadeTarefa.P2,
                "d",
                null,
                null,
                [ctx.membro, ctx.gerente],
                [],
                codigo,
            ),
        );
    const fila = ctx.factory.criarEmailPendenteRepository();
    return { ...ctx, repo, nova, fila, rotina: new EnfileirarPrazos(ctx.factory) };
}

describe("EnfileirarPrazos", () => {
    it("prazo amanhã gera um e-mail por responsável", async () => {
        const { nova, fila, rotina, membro, gerente } = await cenario();
        await nova("a", dia(1));
        expect(await rotina.executar(HOJE)).toBe(2);
        const itens = await fila.pendentes(10);
        expect(itens.map((i) => [i.tipo, i.codigoUsuario, i.codigoAutor]).sort()).toEqual(
            [
                ["tarefa_vence_amanha", membro.codigo, null],
                ["tarefa_vence_amanha", gerente.codigo, null],
            ].sort(),
        );
        expect(itens[0].diaPrazo).toEqual(dia(1));
    });

    it("prazo ontem gera tarefa_atrasou; anteontem e hoje não geram nada", async () => {
        const { nova, fila, rotina } = await cenario();
        await nova("o", dia(-1));
        await nova("ao", dia(-2));
        await nova("h", dia(0));
        expect(await rotina.executar(HOJE)).toBe(2);
        expect((await fila.pendentes(10)).map((i) => i.tipo)).toEqual(["tarefa_atrasou", "tarefa_atrasou"]);
    });

    it("ignora concluída, em análise e tarefa na lixeira", async () => {
        const { nova, repo, rotina, fila, membro } = await cenario();
        await nova("c", dia(1), StatusTarefa.CONCLUIDA);
        await nova("an", dia(1), StatusTarefa.ANALISE);
        await nova("lx", dia(1));
        await repo.moverParaLixeira("lx", membro.codigo, HOJE);
        expect(await rotina.executar(HOJE)).toBe(0);
        expect(await fila.pendentes(10)).toHaveLength(0);
    });

    it("prazo com horário (meio-dia vindo da tela) conta pelo dia", async () => {
        const { nova, fila, rotina } = await cenario();
        await nova("hr", new Date(dia(1).getTime() + 15 * 3_600_000));
        expect(await rotina.executar(HOJE)).toBe(2);
        const itens = await fila.pendentes(10);
        expect(itens.map((i) => i.tipo)).toEqual(["tarefa_vence_amanha", "tarefa_vence_amanha"]);
        expect(itens[0].diaPrazo).toEqual(dia(1));
    });

    it("ignora projeto inativo", async () => {
        const { nova, rotina, fila, factory, membro } = await cenario();
        const inativo = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Encerrado", "d", dia(-30), dia(30), StatusProjeto.CONCLUIDO, [membro], "projeto-inativo"));
        await nova("pi", dia(1), StatusTarefa.PENDENTE, inativo);
        expect(await rotina.executar(HOJE)).toBe(0);
        expect(await fila.pendentes(10)).toHaveLength(0);
    });

    it("rodar duas vezes no mesmo dia não duplica", async () => {
        const { nova, fila, rotina } = await cenario();
        await nova("a", dia(1));
        await rotina.executar(HOJE);
        await rotina.executar(HOJE);
        expect(await fila.pendentes(10)).toHaveLength(2);
    });

    it("prazo mudado para outro amanhã gera de novo", async () => {
        const { nova, repo, fila, rotina } = await cenario();
        await nova("a", dia(1));
        await rotina.executar(HOJE);
        const t = (await repo.buscarPorCodigo("a"))!;
        await repo.editar(
            new Tarefa(
                t.projeto,
                t.titulo,
                t.dataInicio,
                dia(2),
                t.status,
                t.prioridade,
                t.descricao,
                null,
                null,
                t.responsaveis,
                [],
                t.codigo,
            ),
        );
        expect(await rotina.executar(dia(1))).toBe(2);
        expect(await fila.pendentes(10)).toHaveLength(4);
    });
});
