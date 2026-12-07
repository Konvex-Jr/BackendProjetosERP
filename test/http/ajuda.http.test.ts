import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

/** Sessão 29b: chaves de ajuda do Dash que cada pessoa já viu. */
describe("Ajuda do Dash (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;

    beforeEach(async () => {
        ctx = await criarContexto();
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => {
        await servidor.fechar();
    });

    const vistas = async (usuario = ctx.membro) => (await servidor.chamar("get", "/ajuda/vistas", { usuario })).corpo.vistas;
    const marcar = (chave: unknown, usuario = ctx.membro) => servidor.chamar("post", "/ajuda/vistas", { usuario, corpo: { chave } });

    it("grava as chaves vistas e devolve em ordem alfabética, sem repetir", async () => {
        expect(await vistas()).toEqual([]);
        expect((await marcar("passeio:tarefas")).status).toBe(204);
        expect((await marcar("boas-vindas")).status).toBe(204);
        expect((await marcar("boas-vindas")).status).toBe(204);
        expect(await vistas()).toEqual(["boas-vindas", "passeio:tarefas"]);
    });

    it("cada pessoa tem as suas; limpar apaga só as de quem pede", async () => {
        await marcar("boas-vindas");
        await marcar("boas-vindas", ctx.gerente);
        expect(await vistas(ctx.gerente)).toEqual(["boas-vindas"]);
        expect((await servidor.chamar("delete", "/ajuda/vistas", { usuario: ctx.membro })).status).toBe(204);
        expect(await vistas()).toEqual([]);
        expect(await vistas(ctx.gerente)).toEqual(["boas-vindas"]);
    });

    it("chave fora do padrão: 400 com o código", async () => {
        for (const chave of ["Tarefas", "", "a".repeat(61), 42, null]) {
            const r = await marcar(chave);
            expect([r.status, r.corpo.codigo]).toEqual([400, "AJUDA_CHAVE_INVALIDA"]);
        }
        const semCorpo = await servidor.chamar("post", "/ajuda/vistas", { usuario: ctx.membro });
        expect(semCorpo.status).toBe(400);
        expect(await vistas()).toEqual([]);
    });

    it("sem login: 401", async () => {
        expect((await servidor.chamar("get", "/ajuda/vistas")).status).toBe(401);
        expect((await servidor.chamar("post", "/ajuda/vistas", { corpo: { chave: "boas-vindas" } })).status).toBe(401);
        expect((await servidor.chamar("delete", "/ajuda/vistas")).status).toBe(401);
    });
});
