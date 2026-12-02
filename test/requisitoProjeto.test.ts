import RequisitoProjeto from "../source/domain/entity/RequisitoProjeto";
import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";

/** Sessão 33b: requisitos do projeto (entidade e repositório em memória; o do banco está em integracao/requisitos.int.ts). */
describe("RequisitoProjeto", () => {
    it("valida tipo e texto e recorta espaços", () => {
        expect(() => new RequisitoProjeto("p", "XX", 1, "a")).toThrow(expect.objectContaining({ codigo: "REQUISITO_TIPO_INVALIDO" }));
        expect(() => new RequisitoProjeto("p", "RF", 1, "   ")).toThrow(expect.objectContaining({ codigo: "REQUISITO_TEXTO_INVALIDO" }));
        expect(() => new RequisitoProjeto("p", "RF", 1, "x".repeat(1001))).toThrow(
            expect.objectContaining({ codigo: "REQUISITO_TEXTO_INVALIDO" }),
        );
        expect(new RequisitoProjeto("p", "RN", 1, "  Regra  ").texto).toBe("Regra");
    });

    it("rótulo com dois dígitos no mínimo", () => {
        expect(new RequisitoProjeto("p", "RF", 1, "a").rotulo).toBe("RF01");
        expect(new RequisitoProjeto("p", "RNF", 12, "a").rotulo).toBe("RNF12");
        expect(new RequisitoProjeto("p", "AC", 100, "a").rotulo).toBe("AC100");
        expect(new RequisitoProjeto("p", "AC", 3, "a").toJSON()).toEqual(
            expect.objectContaining({ tipo: "AC", numero: 3, rotulo: "AC03" }),
        );
    });
});

describe("RequisitoRepositoryMemory", () => {
    it("numera a partir do maior do tipo, lista na ordem RF, RNF, RN, AC e libera o número do maior excluído", async () => {
        const { factory, membro } = await criarContexto();
        const projeto = await criarProjeto(factory, membro);
        const repo = factory.criarRequisitoRepository();
        await repo.criarVarios(projeto.codigo, "AC", ["aceite"]);
        const rf = await repo.criarVarios(projeto.codigo, "RF", ["a", "b"]);
        await repo.criarVarios(projeto.codigo, "RN", ["regra"]);
        expect(rf.map((r) => r.rotulo)).toEqual(["RF01", "RF02"]);
        expect((await repo.listarDoProjeto(projeto.codigo)).map((r) => r.rotulo)).toEqual(["RF01", "RF02", "RN01", "AC01"]);

        await repo.excluir(rf[1].codigo);
        expect((await repo.criarVarios(projeto.codigo, "RF", ["c"]))[0].rotulo).toBe("RF02");
        expect(await repo.listarDoProjeto("outro")).toEqual([]);
    });

    it("edita o texto e conta as tarefas ligadas, inclusive na lixeira", async () => {
        const { factory, membro } = await criarContexto();
        const projeto = await criarProjeto(factory, membro);
        const repo = factory.criarRequisitoRepository();
        const [r] = await repo.criarVarios(projeto.codigo, "RF", ["a"]);
        expect((await repo.editarTexto(r.codigo, " novo ")).texto).toBe("novo");
        expect((await repo.buscarPorCodigo(r.codigo))!.texto).toBe("novo");

        const tarefas = factory.criarTarefaRepository();
        const t = await criarTarefa(factory, membro, projeto, "ligada");
        await tarefas.editar(t.comCronograma({ ...t.cronograma, requisitos: [r.codigo] }));
        expect(await repo.contarTarefas(r.codigo)).toEqual({ total: 1, naLixeira: 0 });
        await tarefas.moverParaLixeira(t.codigo, membro.codigo, new Date());
        expect(await repo.contarTarefas(r.codigo)).toEqual({ total: 1, naLixeira: 1 });
    });
});
