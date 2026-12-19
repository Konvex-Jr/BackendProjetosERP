import { cadastrarComSenha, criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

/** Auditoria de 13/11/2026: o login limita as tentativas erradas por e-mail e IP. */
describe("Limite de tentativas no login", () => {
    let servidor: Awaited<ReturnType<typeof subirServidor>>;

    beforeEach(async () => {
        const ctx = await criarContexto();
        await cadastrarComSenha(
            ctx.factory,
            {
                nome: "Carla",
                email: "carla@konvex.com.br",
                senioridade: ctx.senioridade,
                curso: "Engenharia Mecânica",
            },
            "Senha@certa1",
        );
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const entrar = (email: string, senha: string) => servidor.chamar("post", "/auth/login", { corpo: { email, senha } });

    it("depois de 5 senhas erradas responde 429, mesmo com a senha certa", async () => {
        for (let i = 0; i < 5; i++) expect((await entrar("carla@konvex.com.br", "errada")).status).toBe(401);
        const bloqueado = await entrar("carla@konvex.com.br", "Senha@certa1");
        expect(bloqueado.status).toBe(429);
        expect(bloqueado.corpo.codigo).toBe("MUITAS_TENTATIVAS");
        expect(bloqueado.corpo.message).toMatch(/minuto/);
    });

    it("o bloqueio vale só para o e-mail errado; login certo zera a contagem", async () => {
        for (let i = 0; i < 4; i++) await entrar("carla@konvex.com.br", "errada");
        expect((await entrar("carla@konvex.com.br", "Senha@certa1")).status).toBe(200);
        for (let i = 0; i < 4; i++) expect((await entrar("carla@konvex.com.br", "errada")).status).toBe(401);
        expect((await entrar("outra@konvex.com.br", "errada")).status).toBe(401);
    });

    it("respostas da API levam cabeçalhos de segurança e não dizem que é Express", async () => {
        const r = await entrar("carla@konvex.com.br", "errada");
        expect(r.headers.get("x-content-type-options")).toBe("nosniff");
        expect(r.headers.get("x-frame-options")).toBe("DENY");
        expect(r.headers.get("x-powered-by")).toBeNull();
        // Teste de invasão de 18/12/2026.
        expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
    });

    // Teste de invasão de 18/12/2026: 1,9 MB de "e-mail" por tentativa ficava na memória do limite para sempre.
    it("e-mail gigante é só mais uma credencial inválida", async () => {
        const r = await entrar("a".repeat(500_000) + "@konvex.com.br", "errada");
        expect(r.status).toBe(401);
        expect(r.corpo.codigo).toBe("ACESSO_NAO_AUTORIZADO");
    });

    // Teste de invasão de 18/12/2026: a senha atual errada não tinha limite.
    it("trocar a senha: 5 senhas atuais erradas bloqueiam por 15 minutos, mesmo com a certa", async () => {
        const sessao = (await entrar("carla@konvex.com.br", "Senha@certa1")).corpo;
        const trocar = (senhaAtual: string) =>
            servidor.chamar("put", "/auth/senha", {
                cabecalhos: { "access-token": sessao.token },
                corpo: { senhaAtual, novaSenha: "Outra@senha2" },
            });
        for (let i = 0; i < 5; i++) expect((await trocar("errada" + i)).corpo.codigo).toBe("SENHA_ATUAL_INCORRETA");
        const bloqueado = await trocar("Senha@certa1");
        expect(bloqueado.status).toBe(429);
        expect(bloqueado.corpo.codigo).toBe("MUITAS_TENTATIVAS");
        expect((await entrar("carla@konvex.com.br", "Senha@certa1")).status).toBe(200);
    });

    it("trocar a senha: senha fraca não conta como tentativa, e acertar zera a contagem", async () => {
        const sessao = (await entrar("carla@konvex.com.br", "Senha@certa1")).corpo;
        const trocar = (senhaAtual: string, novaSenha: string) =>
            servidor.chamar("put", "/auth/senha", { cabecalhos: { "access-token": sessao.token }, corpo: { senhaAtual, novaSenha } });
        for (let i = 0; i < 4; i++) await trocar("errada", "Outra@senha2");
        for (let i = 0; i < 3; i++) expect((await trocar("Senha@certa1", "fraca")).corpo.codigo).toBe("SENHA_FRACA");
        expect((await trocar("Senha@certa1", "Outra@senha2")).status).toBe(200);
        for (let i = 0; i < 4; i++) expect((await trocar("errada", "Mais@uma3")).corpo.codigo).toBe("SENHA_ATUAL_INCORRETA");
    });
});
