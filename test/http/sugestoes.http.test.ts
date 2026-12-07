import Usuario from "../../source/domain/entity/Usuario";
import StatusPessoa from "../../source/domain/enum/StatusPessoa";
import GerirAjuda from "../../source/useCases/ajuda/GerirAjuda";
import { criarContexto } from "../fixtures";
import { comPapel } from "../papel";
import { subirServidor } from "./servidorTeste";

/** Sessão 29b: caixa de sugestões do Dash; a diretoria lê a lista. */
describe("Sugestões (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let diretora: Usuario;
    let trainee: Usuario;

    beforeEach(async () => {
        ctx = await criarContexto();
        diretora = comPapel(new Usuario("Dora Diretora", "dora@konvex.com.br", true, "x", ctx.senioridade, "usr-dora"), "diretor");
        trainee = comPapel(
            new Usuario("Téo Trainee", "teo@konvex.com.br", true, "x", ctx.senioridade, "usr-teo", { status: StatusPessoa.TRAINEE }),
            "membro",
        );
        for (const u of [diretora, trainee]) await ctx.factory.criarUsuarioRepository().criar(u);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => {
        await servidor.fechar();
    });

    const enviar = (corpo: object, usuario: Usuario = ctx.membro) => servidor.chamar("post", "/sugestoes", { usuario, corpo });
    const listar = (usuario: Usuario) => servidor.chamar("get", "/sugestoes", { usuario });

    it("membro e trainee enviam; a diretora lê a mais nova primeiro, com o nome e o texto sem espaços nas pontas", async () => {
        const a = await enviar({ tipo: "problema", texto: "  O filtro some  ", tela: "/tarefas" });
        expect(a.status).toBe(200);
        expect(typeof a.corpo.codigo).toBe("string");
        expect((await enviar({ tipo: "melhoria", texto: "Filtro por data" }, trainee)).status).toBe(200);
        const r = await listar(diretora);
        expect(r.status).toBe(200);
        expect(r.corpo.sugestoes.map((s: any) => [s.tipo, s.texto, s.tela, s.autorNome])).toEqual([
            ["melhoria", "Filtro por data", "", "Téo Trainee"],
            ["problema", "O filtro some", "/tarefas", "Ana Silva"],
        ]);
        expect(typeof r.corpo.sugestoes[0].criadaEm).toBe("string");
    });

    it("quem não tem sugestoes.ver não lê: 403", async () => {
        expect((await listar(ctx.membro)).status).toBe(403);
        expect((await listar(ctx.gerente)).status).toBe(403);
    });

    it("campos inválidos: 400 com o código de cada um", async () => {
        const casos: [object, string][] = [
            [{ tipo: "problema", texto: "   " }, "SUGESTAO_TEXTO_OBRIGATORIO"],
            [{ tipo: "problema" }, "SUGESTAO_TEXTO_OBRIGATORIO"],
            [{ tipo: "problema", texto: "a".repeat(2001) }, "SUGESTAO_TEXTO_LONGO"],
            [{ tipo: "bug", texto: "algo" }, "SUGESTAO_TIPO_INVALIDO"],
            [{ tipo: "melhoria", texto: "algo", tela: "/".repeat(201) }, "SUGESTAO_TELA_INVALIDA"],
            [{ tipo: "melhoria", texto: "algo", tela: 5 }, "SUGESTAO_TELA_INVALIDA"],
        ];
        for (const [corpo, codigo] of casos) {
            const r = await enviar(corpo);
            expect([r.status, r.corpo.codigo]).toEqual([400, codigo]);
        }
        expect((await enviar({ tipo: "melhoria", texto: "a".repeat(2000) })).status).toBe(200);
    });

    it("até 20 por dia; a 21ª é recusada", async () => {
        for (let i = 0; i < 20; i++) expect((await enviar({ tipo: "melhoria", texto: `ideia ${i}` })).status).toBe(200);
        const r = await enviar({ tipo: "melhoria", texto: "mais uma" });
        expect([r.status, r.corpo.codigo]).toEqual([400, "SUGESTAO_LIMITE_DIARIO"]);
        expect((await enviar({ tipo: "melhoria", texto: "de outra pessoa" }, trainee)).status).toBe(200);
    });

    it("sem login: 401", async () => {
        expect((await servidor.chamar("post", "/sugestoes", { corpo: { tipo: "melhoria", texto: "x" } })).status).toBe(401);
        expect((await servidor.chamar("get", "/sugestoes")).status).toBe(401);
    });

    it("o limite conta pelo dia de São Paulo: às 23h50 do dia 9 cheio, às 0h10 do dia 10 aceita", async () => {
        let agora = new Date("2026-12-10T02:50:00.000Z"); // 09/12 23h50 em São Paulo
        const caso = new GerirAjuda(ctx.factory, () => agora);
        for (let i = 0; i < 20; i++) await caso.enviarSugestao(ctx.membro.codigo, { tipo: "melhoria", texto: `ideia ${i}` });
        await expect(caso.enviarSugestao(ctx.membro.codigo, { tipo: "melhoria", texto: "x" })).rejects.toMatchObject({
            codigo: "SUGESTAO_LIMITE_DIARIO",
        });
        agora = new Date("2026-12-10T03:10:00.000Z"); // 10/12 0h10
        await expect(caso.enviarSugestao(ctx.membro.codigo, { tipo: "melhoria", texto: "x" })).resolves.toHaveProperty("codigo");
    });
});
