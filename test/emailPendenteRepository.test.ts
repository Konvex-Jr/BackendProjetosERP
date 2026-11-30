import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import { NovoEmail } from "../source/domain/interfaces/EmailPendenteRepositoryInterface";

const novo = (extra: Partial<NovoEmail> = {}): NovoEmail => ({
    codigoUsuario: "u1",
    tipo: "tarefa_recebida",
    codigoTarefa: "t1",
    codigoAutor: null,
    diaPrazo: null,
    ...extra,
});

describe("fila de e-mails (memória)", () => {
    const repo = () => new MemoryRepositoryFactory().criarEmailPendenteRepository();

    it("enfileirar vazio não faz nada", async () => {
        const r = repo();
        await r.enfileirar([]);
        expect(await r.pendentes(20)).toEqual([]);
    });

    it("prazo repetido vira uma linha só; outro dia entra", async () => {
        const r = repo();
        const prazo = novo({ tipo: "tarefa_vence_amanha", diaPrazo: new Date("2026-12-01T00:00:00.000Z") });
        await r.enfileirar([prazo]);
        await r.enfileirar([prazo]);
        await r.enfileirar([{ ...prazo, diaPrazo: new Date("2026-12-02T00:00:00.000Z") }]);
        expect(await r.pendentes(20)).toHaveLength(2);
    });

    it("pendentes respeita a ordem e o limite e esconde enviados e descartados", async () => {
        const r = repo();
        await r.enfileirar([novo({ codigoTarefa: "a" }), novo({ codigoTarefa: "b" }), novo({ codigoTarefa: "c" })]);
        const [a, b, c] = await r.pendentes(20);
        expect([a, b, c].map((x) => x.codigoTarefa)).toEqual(["a", "b", "c"]);
        await r.marcarEnviado(a.codigo, new Date());
        await r.descartar(b.codigo, new Date());
        expect((await r.pendentes(20)).map((x) => x.codigoTarefa)).toEqual(["c"]);
        expect(await r.pendentes(0)).toEqual([]);
    });

    it("registrarFalha soma tentativas", async () => {
        const r = repo();
        await r.enfileirar([novo()]);
        const [e] = await r.pendentes(1);
        expect(await r.registrarFalha(e.codigo, "x")).toBe(1);
        expect(await r.registrarFalha(e.codigo, "y")).toBe(2);
        expect((await r.pendentes(1))[0].tentativas).toBe(2);
    });

    it("apagarAntigos só apaga enviados ou descartados antes do limite", async () => {
        const r = repo();
        await r.enfileirar([
            novo({ codigoTarefa: "a" }),
            novo({ codigoTarefa: "b" }),
            novo({ codigoTarefa: "c" }),
            novo({ codigoTarefa: "d" }),
        ]);
        const [a, b, c] = await r.pendentes(20);
        await r.marcarEnviado(a.codigo, new Date("2026-01-01T00:00:00Z"));
        await r.descartar(b.codigo, new Date("2026-01-02T00:00:00Z"));
        await r.marcarEnviado(c.codigo, new Date("2026-06-01T00:00:00Z"));
        expect(await r.apagarAntigos(new Date("2026-03-01T00:00:00Z"))).toBe(2);
        expect((await r.pendentes(20)).map((x) => x.codigoTarefa)).toEqual(["d"]);
        expect(await r.apagarAntigos(new Date("2027-01-01T00:00:00Z"))).toBe(1);
    });
});

describe("configuração de avisos e rotinas (memória)", () => {
    it("config padrão 8 e salvar 12 lê 12", async () => {
        const c = new MemoryRepositoryFactory().criarConfigAvisosRepository();
        expect(await c.obter()).toEqual({ limiteSobrecarga: 8 });
        await c.salvar({ limiteSobrecarga: 12 });
        expect(await c.obter()).toEqual({ limiteSobrecarga: 12 });
    });

    it("rotina sem registro é null e registrar sobrescreve", async () => {
        const r = new MemoryRepositoryFactory().criarRotinaExecucaoRepository();
        expect(await r.ultimoDia("x")).toBeNull();
        await r.registrar("x", new Date("2026-11-29T00:00:00.000Z"));
        await r.registrar("x", new Date("2026-11-30T00:00:00.000Z"));
        expect(await r.ultimoDia("x")).toEqual(new Date("2026-11-30T00:00:00.000Z"));
    });
});
