import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";
import Usuario from "../../source/domain/entity/Usuario";

describe("Pausas e feriados (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let diretor: Usuario;

    beforeEach(async () => {
        ctx = await criarContexto();
        diretor = comPapel(new Usuario("Dora", "dora@konvex.com.br", true, "x", ctx.senioridade, "usr-dora"), "diretor");
        await ctx.factory.criarUsuarioRepository().criar(diretor);
        servidor = await subirServidor(ctx.factory);
    });
    afterEach(async () => servidor.fechar());

    it("sem login: 401", async () => {
        expect((await servidor.chamar("get", "/pausas")).status).toBe(401);
        expect((await servidor.chamar("put", "/config/pausas", { corpo: { pausas: [] } })).status).toBe(401);
    });

    it("membro lê (200) e não grava (403)", async () => {
        expect((await servidor.chamar("get", "/pausas", { usuario: ctx.membro })).status).toBe(200);
        expect((await servidor.chamar("put", "/config/pausas", { usuario: ctx.membro, corpo: { pausas: [] } })).status).toBe(403);
    });

    it("diretor grava com data da tela ao meio-dia e o membro lê o mesmo dia", async () => {
        const r = await servidor.chamar("put", "/config/pausas", {
            usuario: diretor,
            corpo: { pausas: [{ nome: "Recesso", tipo: "pausa", inicio: "2026-12-21T15:00:00Z", fim: "2026-12-23T15:00:00Z" }] },
        });
        expect(r.status).toBe(200);
        const lido = await servidor.chamar("get", "/pausas", { usuario: ctx.membro });
        expect(lido.corpo).toEqual([expect.objectContaining({ nome: "Recesso", tipo: "pausa", inicio: "2026-12-21", fim: "2026-12-23" })]);
    });

    it("fim antes do início: 400 PAUSA_INVALIDA", async () => {
        const r = await servidor.chamar("put", "/config/pausas", {
            usuario: diretor,
            corpo: { pausas: [{ nome: "A", tipo: "feriado", inicio: "2026-12-02", fim: "2026-12-01" }] },
        });
        expect(r.status).toBe(400);
        expect(r.corpo.codigo ?? r.corpo.code).toBe("PAUSA_INVALIDA");
    });
});
