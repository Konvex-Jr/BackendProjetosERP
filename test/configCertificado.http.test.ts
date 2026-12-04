import { criarContexto } from "./fixtures";
import { subirServidor } from "./http/servidorTeste";
import { comPapel } from "./papel";
import Usuario from "../source/domain/entity/Usuario";

describe("Config do certificado (HTTP)", () => {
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
        expect((await servidor.chamar("get", "/config/certificado")).status).toBe(401);
        expect((await servidor.chamar("put", "/config/certificado", { corpo: {} })).status).toBe(401);
    });

    it("membro: 403 nos dois", async () => {
        expect((await servidor.chamar("get", "/config/certificado", { usuario: ctx.membro })).status).toBe(403);
        const r = await servidor.chamar("put", "/config/certificado", {
            usuario: ctx.membro,
            corpo: { presidenteNome: "A", orientadorNome: "B" },
        });
        expect(r.status).toBe(403);
    });

    it("diretor lê vazio e grava aparado", async () => {
        const lido = await servidor.chamar("get", "/config/certificado", { usuario: diretor });
        expect(lido.status).toBe(200);
        expect(lido.corpo).toEqual({ presidenteNome: "", orientadorNome: "" });
        const r = await servidor.chamar("put", "/config/certificado", {
            usuario: diretor,
            corpo: { presidenteNome: "  Ana Souza ", orientadorNome: "Prof. Rui Lima" },
        });
        expect(r.status).toBe(200);
        expect(r.corpo).toEqual({ presidenteNome: "Ana Souza", orientadorNome: "Prof. Rui Lima" });
        expect((await servidor.chamar("get", "/config/certificado", { usuario: diretor })).corpo).toEqual({
            presidenteNome: "Ana Souza",
            orientadorNome: "Prof. Rui Lima",
        });
        const vazio = await servidor.chamar("put", "/config/certificado", {
            usuario: diretor,
            corpo: { presidenteNome: "", orientadorNome: "" },
        });
        expect(vazio.status).toBe(200);
    });

    it.each([
        [{ presidenteNome: "x".repeat(121), orientadorNome: "B" }],
        [{ presidenteNome: "A", orientadorNome: 3 }],
        [{ presidenteNome: null, orientadorNome: "B" }],
        [{ orientadorNome: "B" }],
    ])("corpo %p: 400 NOME_CERTIFICADO_INVALIDO", async (corpo) => {
        const r = await servidor.chamar("put", "/config/certificado", { usuario: diretor, corpo });
        expect(r.status).toBe(400);
        expect(r.corpo.codigo ?? r.corpo.code).toBe("NOME_CERTIFICADO_INVALIDO");
    });
});
