import EnvioEmailMemoria from "../../source/infra/email/EnvioEmailMemoria";
import { cadastrarComSenha, criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

// Cada tentativa confere uma senha com bcrypt (uns 70 ms); com a suíte inteira em paralelo, 5 s não bastam.
jest.setTimeout(30000);

/** Auditoria de 13/11/2026: o login limita as tentativas erradas por e-mail e IP. */
describe("Limite de tentativas no login", () => {
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let ctx: Awaited<ReturnType<typeof criarContexto>>;

    beforeEach(async () => {
        ctx = await criarContexto();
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
        const trocada = await trocar("Senha@certa1", "Outra@senha2");
        expect(trocada.status).toBe(200);
        // A troca encerra a sessão antiga; a aba segue com o token novo da resposta.
        sessao.token = trocada.corpo.token;
        for (let i = 0; i < 4; i++) expect((await trocar("errada", "Mais@uma3")).corpo.codigo).toBe("SENHA_ATUAL_INCORRETA");
    });

    // Teste de invasão de 18/12/2026: o 429 só dizia o tempo no texto.
    it("o 429 leva Retry-After em segundos", async () => {
        for (let i = 0; i < 5; i++) await entrar("carla@konvex.com.br", "errada");
        const bloqueado = await entrar("carla@konvex.com.br", "errada");
        expect(bloqueado.status).toBe(429);
        const espera = Number(bloqueado.headers.get("retry-after"));
        expect(espera).toBeGreaterThan(0);
        expect(espera).toBeLessThanOrEqual(15 * 60);
    });

    // Teste de invasão de 18/12/2026: limite por conta, contra muitos endereços testando a mesma pessoa.
    it("conta barrada por erros de vários endereços volta a entrar pelo Esqueci a senha, que derruba os tokens antigos", async () => {
        const de = (ip: string, senha: string) =>
            servidor.chamar("post", "/auth/login", {
                corpo: { email: "carla@konvex.com.br", senha },
                cabecalhos: { "X-Forwarded-For": ip },
            });
        const antes = (await de("10.9.0.1", "Senha@certa1")).corpo;
        for (let ip = 2; ip <= 5; ip++) {
            for (let i = 0; i < 5; i++) expect((await de(`10.9.0.${ip}`, "errada")).status).toBe(401);
        }
        const barrada = await de("10.9.0.50", "Senha@certa1");
        expect(barrada.status).toBe(429);
        expect(Number(barrada.headers.get("retry-after"))).toBeGreaterThan(0);

        const envio = ctx.factory.criarEnvioEmail() as EnvioEmailMemoria;
        await servidor.chamar("post", "/auth/esqueci-senha", { corpo: { email: "carla@konvex.com.br" } });
        await new Promise((r) => setTimeout(r, 50));
        const link = envio.ultimoLink("carla@konvex.com.br")!;
        const nova = await servidor.chamar("post", `/auth/link-senha/${link}`, {
            corpo: { senha: "Outra@senha2", confirmacao: "Outra@senha2" },
        });
        expect(nova.status).toBe(200);

        // O link encerra as sessões antigas, inclusive o token de acesso de antes.
        const eu = (token: string) => servidor.chamar("get", "/auth/me", { cabecalhos: { "access-token": token } });
        expect((await eu(antes.token)).status).toBe(401);
        expect((await eu(nova.corpo.token)).status).toBe(200);
        // E zera a contagem da conta: ela entra de um endereço novo.
        expect((await de("10.9.0.51", "Outra@senha2")).status).toBe(200);
    });
});
