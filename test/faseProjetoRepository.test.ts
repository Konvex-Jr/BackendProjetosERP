import FaseProjeto from "../source/domain/entity/FaseProjeto";
import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";

/** Sessão 33a: fases do cronograma em memória (a versão em banco está em integracao/tarefas.int.ts). */
describe("FaseProjetoRepositoryMemory", () => {
    it("substituir grava na ordem da lista e solta as tarefas da fase que saiu", async () => {
        const { factory, membro } = await criarContexto();
        const projeto = await criarProjeto(factory, membro);
        const fases = factory.criarFaseProjetoRepository();
        const f1 = new FaseProjeto(" Descoberta ", "", "azul", 7);
        const f2 = new FaseProjeto("Entrega", "Site no ar", "verde", 3);
        await fases.substituir(projeto.codigo, [f1, f2]);
        expect((await fases.listarDoProjeto(projeto.codigo)).map((f) => [f.nome, f.entrega, f.ordem])).toEqual([
            ["Descoberta", null, 0],
            ["Entrega", "Site no ar", 1],
        ]);

        const repo = factory.criarTarefaRepository();
        const t = await criarTarefa(factory, membro, projeto, "t-fase");
        await repo.editar(t.comCronograma({ codigoFase: f1.codigo, horasEstimadas: 3 }));
        await fases.substituir(projeto.codigo, [f2]);
        const lida = (await repo.buscarPorCodigo(t.codigo))!;
        expect([lida.codigoFase, lida.horasEstimadas]).toEqual([null, 3]);
        expect(await fases.listarDoProjeto("outro")).toEqual([]);
    });

    it("fase valida nome (1 a 80), entrega (até 300) e cor", () => {
        expect(() => new FaseProjeto("  ", null, "azul", 0)).toThrow(expect.objectContaining({ codigo: "NOME_FASE_INVALIDO" }));
        expect(() => new FaseProjeto("x".repeat(81), null, "azul", 0)).toThrow(expect.objectContaining({ codigo: "NOME_FASE_INVALIDO" }));
        expect(() => new FaseProjeto("F", "x".repeat(301), "azul", 0)).toThrow(expect.objectContaining({ codigo: "ENTREGA_FASE_LONGA" }));
        expect(() => new FaseProjeto("F", null, "#fff" as never, 0)).toThrow(expect.objectContaining({ codigo: "COR_FASE_INVALIDA" }));
    });
});
