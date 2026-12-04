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

    it("sem login: 401; membro: 403", async () => {
        expect((await servidor.chamar("get", "/config/certificado")).status).toBe(401);
        expect((await servidor.chamar("get", "/config/certificado", { usuario: ctx.membro })).status).toBe(403);
        const r = await servidor.chamar("put", "/config/certificado", {
            usuario: ctx.membro,
            corpo: { orientadorNome: "A", orientadorEmail: "a@b.com" },
        });
        expect(r.status).toBe(403);
    });

    it("diretor lê vazio e grava aparado, e-mail em minúsculas", async () => {
        expect((await servidor.chamar("get", "/config/certificado", { usuario: diretor })).corpo).toEqual({
            orientadorNome: "",
            orientadorEmail: "",
        });
        const r = await servidor.chamar("put", "/config/certificado", {
            usuario: diretor,
            corpo: { orientadorNome: "  Prof. Rui Lima ", orientadorEmail: " Rui@Universidade.br " },
        });
        expect(r.corpo).toEqual({ orientadorNome: "Prof. Rui Lima", orientadorEmail: "rui@universidade.br" });
    });

    it.each([
        [{ orientadorNome: "   ", orientadorEmail: "a@b.com" }, "NOME_CERTIFICADO_INVALIDO"],
        [{ orientadorNome: "x".repeat(121), orientadorEmail: "a@b.com" }, "NOME_CERTIFICADO_INVALIDO"],
        [{ orientadorEmail: "a@b.com" }, "NOME_CERTIFICADO_INVALIDO"],
        [{ orientadorNome: "Rui", orientadorEmail: "sem-arroba" }, "EMAIL_ORIENTADOR_INVALIDO"],
        [{ orientadorNome: "Rui" }, "EMAIL_ORIENTADOR_INVALIDO"],
    ])("corpo %p: 400 %s", async (corpo, codigo) => {
        const r = await servidor.chamar("put", "/config/certificado", { usuario: diretor, corpo });
        expect([r.status, r.corpo.codigo]).toEqual([400, codigo]);
    });
});
