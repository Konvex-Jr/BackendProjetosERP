import Projeto from "../source/domain/entity/Projeto";
import Usuario from "../source/domain/entity/Usuario";
import { criarContexto, dataFim, dataInicio } from "./fixtures";

/** Histórico de liderança (sessão 35a): o repositório em memória segue a mesma regra do banco (liderancas.int.ts). */
describe("histórico de liderança dos projetos", () => {
    const dia = (iso: string) => jest.setSystemTime(new Date(`${iso}T15:00:00.000Z`));
    const resumo = async (repo: any, codigoProjeto: string) =>
        (await repo.listarLiderancas())
            .filter((l: any) => l.codigoProjeto === codigoProjeto)
            .map(
                (l: any) =>
                    `${l.codigoUsuario} ${l.inicio.toISOString().slice(0, 10)} ${l.fim ? l.fim.toISOString().slice(0, 10) : "aberta"}`,
            );

    beforeEach(() => jest.useFakeTimers({ advanceTimers: true }));
    afterEach(() => jest.useRealTimers());

    async function cenario() {
        const { factory, membro, gerente } = await criarContexto();
        const repo = factory.criarProjetoRepository();
        return { repo, a: membro as Usuario, b: gerente as Usuario };
    }
    const novo = (lider: Usuario | null, membros: Usuario[]) =>
        new Projeto("Liderado", "d", dataInicio, dataFim, undefined, membros, "proj-lid").copiar({ lider });

    test("criar com líder abre uma liderança desde hoje", async () => {
        const { repo, a } = await cenario();
        dia("2026-11-10");
        await repo.criar(novo(a, [a]));
        expect(await resumo(repo, "proj-lid")).toEqual([`${a.codigo} 2026-11-10 aberta`]);
    });

    test("trocar o líder num dia posterior fecha a anterior e abre a nova", async () => {
        const { repo, a, b } = await cenario();
        dia("2026-11-10");
        const p = await repo.criar(novo(a, [a, b]));
        dia("2026-11-20");
        await repo.editar(p.copiar({ lider: b }));
        expect(await resumo(repo, "proj-lid")).toEqual([`${a.codigo} 2026-11-10 2026-11-20`, `${b.codigo} 2026-11-20 aberta`]);
    });

    test("trocar e destrocar no mesmo dia não deixa liderança de zero dias", async () => {
        const { repo, a, b } = await cenario();
        dia("2026-11-10");
        const p = await repo.criar(novo(a, [a, b]));
        dia("2026-11-20");
        await repo.editar(p.copiar({ lider: b }));
        await repo.editar(p.copiar({ lider: a }));
        expect(await resumo(repo, "proj-lid")).toEqual([`${a.codigo} 2026-11-10 2026-11-20`, `${a.codigo} 2026-11-20 aberta`]);
    });

    test("tirar o líder fecha a liderança aberta", async () => {
        const { repo, a } = await cenario();
        dia("2026-11-10");
        const p = await repo.criar(novo(a, [a]));
        dia("2026-11-12");
        await repo.editar(p.copiar({ lider: null }));
        expect(await resumo(repo, "proj-lid")).toEqual([`${a.codigo} 2026-11-10 2026-11-12`]);
    });

    test("editar sem mudar o líder não mexe no histórico", async () => {
        const { repo, a } = await cenario();
        dia("2026-11-10");
        const p = await repo.criar(novo(a, [a]));
        dia("2026-11-15");
        await repo.editar(p.copiar({ nome: "Outro nome" } as any));
        expect(await resumo(repo, "proj-lid")).toEqual([`${a.codigo} 2026-11-10 aberta`]);
    });
});
