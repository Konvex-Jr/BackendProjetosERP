import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";

const repo = () => new MemoryRepositoryFactory().criarGoogleContaRepository();
const conta = (extra = {}) => ({ usuarioCodigo: "u1", email: "ana@konvexjr.com.br", refreshToken: "v1.a.b.c", ...extra });

describe("contas Google (memória)", () => {
    afterEach(() => jest.useRealTimers());

    it("buscar devolve null sem conta e a conta depois de salvar", async () => {
        const r = repo();
        expect(await r.buscar("u1")).toBeNull();
        await r.salvar(conta());
        const c = await r.buscar("u1");
        expect(c).toMatchObject({ ...conta(), precisaReconectar: false });
        expect(c!.conectadoEm).toBeInstanceOf(Date);
    });

    it("salvar duas vezes troca a conta e zera precisaReconectar", async () => {
        const r = repo();
        await r.salvar(conta());
        await r.marcarReconectar("u1");
        expect((await r.buscar("u1"))!.precisaReconectar).toBe(true);
        await r.salvar(conta({ refreshToken: "v1.novo.x.y" }));
        const c = await r.buscar("u1");
        expect(c!.refreshToken).toBe("v1.novo.x.y");
        expect(c!.precisaReconectar).toBe(false);
    });

    it("apagar devolve a conta apagada e depois null", async () => {
        const r = repo();
        await r.salvar(conta());
        expect((await r.apagar("u1"))!.refreshToken).toBe("v1.a.b.c");
        expect(await r.buscar("u1")).toBeNull();
        expect(await r.apagar("u1")).toBeNull();
    });

    it("consumirEstado devolve o código uma vez e null na segunda", async () => {
        const r = repo();
        await r.criarEstado("e1", "u1");
        expect(await r.consumirEstado("e1")).toBe("u1");
        expect(await r.consumirEstado("e1")).toBeNull();
        expect(await r.consumirEstado("inexistente")).toBeNull();
    });

    it("estado de 11 minutos atrás devolve null", async () => {
        jest.useFakeTimers({ now: new Date("2026-12-02T10:00:00Z") });
        const r = repo();
        await r.criarEstado("velho", "u1");
        await r.criarEstado("quase", "u2");
        jest.setSystemTime(new Date("2026-12-02T10:09:00Z"));
        expect(await r.consumirEstado("quase")).toBe("u2");
        await r.criarEstado("velho2", "u1");
        jest.setSystemTime(new Date("2026-12-02T10:11:00Z"));
        expect(await r.consumirEstado("velho")).toBeNull();
    });
});
