import SalvarConfigAvisos from "../source/useCases/config/SalvarConfigAvisos";
import { Permissao, UsuarioAutenticado } from "../source/shared/seguranca/permissoes";
import { criarContexto } from "./fixtures";
import { subirServidor } from "./http/servidorTeste";
import { comPapel } from "./papel";
import Usuario from "../source/domain/entity/Usuario";

describe("Config de avisos (HTTP)", () => {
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
        expect((await servidor.chamar("get", "/config/avisos")).status).toBe(401);
        expect((await servidor.chamar("put", "/config/avisos", { corpo: { limiteSobrecarga: 8 } })).status).toBe(401);
    });

    it("membro: 403 nos dois", async () => {
        expect((await servidor.chamar("get", "/config/avisos", { usuario: ctx.membro })).status).toBe(403);
        const r = await servidor.chamar("put", "/config/avisos", { usuario: ctx.membro, corpo: { limiteSobrecarga: 12 } });
        expect(r.status).toBe(403);
    });

    it("gestão lê 8 e diretor grava 12", async () => {
        const lido = await servidor.chamar("get", "/config/avisos", { usuario: ctx.gerente });
        expect(lido.status).toBe(200);
        expect(lido.corpo).toEqual({ limiteSobrecarga: 8 });
        const r = await servidor.chamar("put", "/config/avisos", { usuario: diretor, corpo: { limiteSobrecarga: 12, extra: "x" } });
        expect(r.status).toBe(200);
        expect(r.corpo).toEqual({ limiteSobrecarga: 12 });
        expect((await servidor.chamar("get", "/config/avisos", { usuario: diretor })).corpo).toEqual({ limiteSobrecarga: 12 });
    });

    it.each([[0], [100], [7.5], ["8"], [null], [undefined]])("valor %p: 400 LIMITE_SOBRECARGA_INVALIDO", async (valor) => {
        const r = await servidor.chamar("put", "/config/avisos", { usuario: diretor, corpo: { limiteSobrecarga: valor } });
        expect(r.status).toBe(400);
        expect(r.corpo.codigo ?? r.corpo.code).toBe("LIMITE_SOBRECARGA_INVALIDO");
        expect(JSON.stringify(r.corpo)).toContain("O limite de sobrecarga precisa ser um número inteiro de 1 a 99.");
    });
});

describe("Config de avisos: leitura", () => {
    it("quem só configura a estrutura também lê (precisa ver o valor na aba)", async () => {
        const ctx = await criarContexto();
        const quem = { codigo: "usr-x", permissoes: [Permissao.CONFIG_ESTRUTURA] } as unknown as UsuarioAutenticado;
        expect(await new SalvarConfigAvisos(ctx.factory).obter(quem)).toEqual({ limiteSobrecarga: 8 });
    });
});
