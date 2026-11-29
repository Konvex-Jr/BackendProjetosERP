import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Excluir senioridade (29/11): só a que ninguém usa; quem não configura recebe 403. */
describe("Excluir senioridade (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;

    beforeEach(async () => {
        ctx = await criarContexto();
        await ctx.factory.criarSenioridadeRepository().criar(new SenioridadeUsuario("estagio", "Estágio", 0, 9));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("senioridade sem ninguém sai da lista", async () => {
        const diretor = comPapel(ctx.gerente, "diretor");
        const r = await servidor.chamar("delete", "/senioridades/estagio", { usuario: diretor });
        expect(r.status).toBe(200);
        expect((await servidor.chamar("get", "/senioridades", { usuario: diretor })).corpo.map((s: any) => s.codigo)).not.toContain(
            "estagio",
        );
    });

    it("senioridade em uso: 409 SENIORIDADE_EM_USO com quantas pessoas", async () => {
        const diretor = comPapel(ctx.gerente, "diretor");
        const r = await servidor.chamar("delete", `/senioridades/${ctx.senioridade.codigo}`, { usuario: diretor });
        expect(r.status).toBe(409);
        expect(r.corpo.codigo).toBe("SENIORIDADE_EM_USO");
        expect(r.corpo.message).toMatch(/\d+ pessoas?/);
    });

    it("membro: 403; inexistente: 404", async () => {
        expect((await servidor.chamar("delete", "/senioridades/estagio", { usuario: ctx.membro })).status).toBe(403);
        const diretor = comPapel(ctx.gerente, "diretor");
        expect((await servidor.chamar("delete", "/senioridades/nao-existe", { usuario: diretor })).status).toBe(404);
    });
});
