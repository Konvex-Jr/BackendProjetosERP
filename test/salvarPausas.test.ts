import SalvarPausas from "../source/useCases/config/SalvarPausas";
import { criarContexto } from "./fixtures";
import { comPapel } from "./papel";
import Usuario from "../source/domain/entity/Usuario";

describe("SalvarPausas", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let diretor: Usuario;
    let uc: SalvarPausas;

    beforeEach(async () => {
        ctx = await criarContexto();
        diretor = comPapel(new Usuario("Dora", "dora@konvex.com.br", true, "x", ctx.senioridade, "usr-dora"), "diretor");
        uc = new SalvarPausas(ctx.factory);
    });

    it("grava a lista inteira e devolve ordenada", async () => {
        const r = await uc.execute({
            quem: diretor,
            pausas: [
                { nome: "Natal", tipo: "feriado", inicio: "2026-12-25", fim: "2026-12-25" },
                { nome: "Recesso", tipo: "pausa", inicio: "2026-12-21T15:00:00Z", fim: "2027-01-02" },
            ],
        });
        expect(r.map((p) => p.toJSON().nome)).toEqual(["Recesso", "Natal"]);
        expect(r[0].toJSON().inicio).toBe("2026-12-21");
        const r2 = await uc.execute({ quem: diretor, pausas: [{ nome: "Só", tipo: "feriado", inicio: "2026-01-01", fim: "2026-01-01" }] });
        expect(r2).toHaveLength(1);
        expect(await uc.listar()).toHaveLength(1);
    });

    it.each([
        [[{ nome: "A", tipo: "pausa", inicio: "2026-12-02", fim: "2026-12-01" }]],
        [[{ nome: "  ", tipo: "pausa", inicio: "2026-12-01", fim: "2026-12-01" }]],
        [[{ nome: "A", tipo: "ferias", inicio: "2026-12-01", fim: "2026-12-01" }]],
        ["x"],
        [null],
        [[null]],
    ])("entrada inválida %p: 400 PAUSA_INVALIDA", async (pausas) => {
        await expect(uc.execute({ quem: diretor, pausas })).rejects.toMatchObject({ codigoHttp: 400, codigo: "PAUSA_INVALIDA" });
    });

    it("codigo que não é UUID: 400 PAUSA_INVALIDA", async () => {
        const pausas = [{ codigo: "abc", nome: "A", tipo: "pausa", inicio: "2026-12-01", fim: "2026-12-01" }];
        await expect(uc.execute({ quem: diretor, pausas })).rejects.toMatchObject({ codigoHttp: 400, codigo: "PAUSA_INVALIDA" });
    });

    it("codigo repetido na lista: 400 PAUSA_INVALIDA", async () => {
        const codigo = "6f1c2c9e-5a53-4d0e-9d57-3f5d1f2b7a10";
        const pausas = [
            { codigo, nome: "A", tipo: "pausa", inicio: "2026-12-01", fim: "2026-12-01" },
            { codigo, nome: "B", tipo: "feriado", inicio: "2026-12-02", fim: "2026-12-02" },
        ];
        await expect(uc.execute({ quem: diretor, pausas })).rejects.toMatchObject({ codigoHttp: 400, codigo: "PAUSA_INVALIDA" });
    });

    it("mesmo UUID em caixas diferentes: 400 PAUSA_INVALIDA", async () => {
        const pausas = [
            { codigo: "6f1c2c9e-5a53-4d0e-9d57-3f5d1f2b7a10", nome: "A", tipo: "pausa", inicio: "2026-12-01", fim: "2026-12-01" },
            { codigo: "6F1C2C9E-5A53-4D0E-9D57-3F5D1F2B7A10", nome: "B", tipo: "feriado", inicio: "2026-12-02", fim: "2026-12-02" },
        ];
        await expect(uc.execute({ quem: diretor, pausas })).rejects.toMatchObject({ codigoHttp: 400, codigo: "PAUSA_INVALIDA" });
    });

    it("grava o codigo em minúsculas", async () => {
        const r = await uc.execute({
            quem: diretor,
            pausas: [{ codigo: "6F1C2C9E-5A53-4D0E-9D57-3F5D1F2B7A10", nome: "A", tipo: "pausa", inicio: "2026-12-01", fim: "2026-12-01" }],
        });
        expect(r[0].codigo).toBe("6f1c2c9e-5a53-4d0e-9d57-3f5d1f2b7a10");
    });

    it("membro: 403", async () => {
        await expect(uc.execute({ quem: ctx.membro, pausas: [] })).rejects.toMatchObject({ codigoHttp: 403 });
    });
});
