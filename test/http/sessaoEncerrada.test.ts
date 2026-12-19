import { cadastrarComSenha, criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

const SENHA = "Senha@forte1";
const EMAIL = "ana@dev.konvex";

function cookieLembrete(headers: Headers): string {
    const linha = headers.getSetCookie().find((l) => l.startsWith("konvex_lembrar=")) ?? "";
    return linha.split(";")[0].slice("konvex_lembrar=".length);
}

// Cada tentativa confere uma senha com bcrypt (uns 70 ms); com a suíte inteira em paralelo, 5 s não bastam.
jest.setTimeout(30000);

/**
 * Teste de invasão de 18/12/2026: o token de acesso seguia valendo até 15 minutos depois de sair ou de trocar a
 * senha. Agora ele leva o código da sessão, e a API recusa o token de uma sessão encerrada.
 */
describe("Token de acesso morre com a sessão", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;

    beforeEach(async () => {
        ctx = await criarContexto();
        await cadastrarComSenha(
            ctx.factory,
            { nome: "Ana Dev", email: EMAIL, senioridade: ctx.senioridade, curso: "Engenharia Mecânica" },
            SENHA,
        );
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const entrar = async (senha = SENHA, manterConectado = false) => {
        const r = await servidor.chamar("post", "/auth/login", { corpo: { email: EMAIL, senha, manterConectado } });
        expect(r.status).toBe(200);
        return { token: r.corpo.token as string, refreshToken: r.corpo.refreshToken as string, cookie: cookieLembrete(r.headers) };
    };
    const eu = async (token: string) => (await servidor.chamar("get", "/auth/me", { cabecalhos: { "access-token": token } })).status;
    const sair = (refreshToken: string) => servidor.chamar("post", "/auth/logout", { corpo: { refreshToken } });
    const renovar = (refreshToken: string) => servidor.chamar("post", "/auth/refresh", { corpo: { refreshToken } });

    it("sair encerra o token de acesso na hora, e só o daquela sessão", async () => {
        const aba1 = await entrar();
        const aba2 = await entrar();
        expect(await eu(aba1.token)).toBe(200);

        expect((await sair(aba1.refreshToken)).status).toBe(200);

        expect(await eu(aba1.token)).toBe(401);
        expect(await eu(aba2.token)).toBe(200);
    });

    it("renovar mantém a sessão: o token anterior segue valendo até sair, e aí caem os dois", async () => {
        const antes = await entrar();
        const renovada = (await renovar(antes.refreshToken)).corpo;
        expect(await eu(antes.token)).toBe(200);
        expect(await eu(renovada.token)).toBe(200);

        await sair(renovada.refreshToken);

        expect(await eu(antes.token)).toBe(401);
        expect(await eu(renovada.token)).toBe(401);
    });

    it("trocar a senha derruba todas as sessões e devolve uma nova para quem trocou", async () => {
        const outra = await entrar();
        const minha = await entrar();

        const troca = await servidor.chamar("put", "/auth/senha", {
            cabecalhos: { "access-token": minha.token },
            corpo: { senhaAtual: SENHA, novaSenha: "Outra@senha2" },
        });
        expect(troca.status).toBe(200);
        expect(troca.corpo).not.toHaveProperty("usuario");

        expect(await eu(minha.token)).toBe(401);
        expect(await eu(outra.token)).toBe(401);
        expect((await renovar(minha.refreshToken)).status).toBe(401);
        expect((await renovar(outra.refreshToken)).status).toBe(401);

        expect(await eu(troca.corpo.token)).toBe(200);
        const renovada = await renovar(troca.corpo.refreshToken);
        expect(renovada.status).toBe(200);
        expect(await eu(renovada.corpo.token)).toBe(200);
    });

    it("trocar a senha refaz o Manter conectado deste navegador; sem cookie, a resposta não manda nenhum", async () => {
        const lembrada = await entrar(SENHA, true);
        expect(lembrada.cookie).not.toBe("");
        const troca = await servidor.chamar("put", "/auth/senha", {
            cabecalhos: { "access-token": lembrada.token, Cookie: `konvex_lembrar=${lembrada.cookie}` },
            corpo: { senhaAtual: SENHA, novaSenha: "Outra@senha2" },
        });
        const novo = cookieLembrete(troca.headers);
        expect(novo).not.toBe("");
        expect(novo).not.toBe(lembrada.cookie);
        const retomar = (cookie: string) =>
            servidor.chamar("post", "/auth/retomar", { cabecalhos: { Cookie: `konvex_lembrar=${cookie}` } });
        expect((await retomar(lembrada.cookie)).status).toBe(401);
        expect((await retomar(novo)).status).toBe(200);

        const semLembrete = await entrar("Outra@senha2");
        const outraTroca = await servidor.chamar("put", "/auth/senha", {
            cabecalhos: { "access-token": semLembrete.token },
            corpo: { senhaAtual: "Outra@senha2", novaSenha: "Mais@uma3senha" },
        });
        expect(outraTroca.status).toBe(200);
        expect(outraTroca.headers.getSetCookie().filter((l) => l.startsWith("konvex_lembrar="))).toEqual([]);
    });

    // Revisão da sessão 30: a saída que cruza com uma renovação chega com o token já trocado.
    it("sair com o refresh token já trocado encerra a sessão inteira", async () => {
        const antes = await entrar();
        const renovada = (await renovar(antes.refreshToken)).corpo;
        const outraAba = await entrar();

        expect((await sair(antes.refreshToken)).status).toBe(200);

        expect(await eu(renovada.token)).toBe(401);
        expect((await renovar(renovada.refreshToken)).status).toBe(401);
        expect(await eu(outraAba.token)).toBe(200);
    });

    it("rajada de senhas atuais erradas na troca: só 5 são conferidas", async () => {
        const sessao = await entrar();
        const respostas = await Promise.all(
            Array.from({ length: 20 }, () =>
                servidor.chamar("put", "/auth/senha", {
                    cabecalhos: { "access-token": sessao.token },
                    corpo: { senhaAtual: "errada", novaSenha: "Outra@senha2" },
                }),
            ),
        );
        expect(respostas.filter((r) => r.corpo.codigo === "SENHA_ATUAL_INCORRETA")).toHaveLength(5);
        expect(respostas.filter((r) => r.status === 429)).toHaveLength(15);
    });

    it("o lembrete de outra pessoa no cookie não vira lembrete de quem trocou a senha", async () => {
        await cadastrarComSenha(
            ctx.factory,
            { nome: "Bia", email: "bia@dev.konvex", senioridade: ctx.senioridade, curso: "Engenharia Mecânica" },
            SENHA,
        );
        const bia = await servidor.chamar("post", "/auth/login", {
            corpo: { email: "bia@dev.konvex", senha: SENHA, manterConectado: true },
        });
        const ana = await entrar();
        const troca = await servidor.chamar("put", "/auth/senha", {
            cabecalhos: { "access-token": ana.token, Cookie: `konvex_lembrar=${cookieLembrete(bia.headers)}` },
            corpo: { senhaAtual: SENHA, novaSenha: "Outra@senha2" },
        });
        expect(troca.status).toBe(200);
        // O cookie é da Bia, que entrou noutra aba: a resposta não mexe nele, e o lembrete dela segue valendo.
        expect(troca.headers.getSetCookie().filter((l) => l.startsWith("konvex_lembrar="))).toEqual([]);
        const retomada = await servidor.chamar("post", "/auth/retomar", {
            cabecalhos: { Cookie: `konvex_lembrar=${cookieLembrete(bia.headers)}` },
        });
        expect(retomada.status).toBe(200);
        expect(retomada.corpo.usuario.email).toBe("bia@dev.konvex");
    });

    it("token reapresentado depois de girado derruba também os tokens de acesso", async () => {
        const sessao = await entrar();
        const renovada = (await renovar(sessao.refreshToken)).corpo;
        expect((await renovar(sessao.refreshToken)).status).toBe(401);
        expect(await eu(renovada.token)).toBe(401);
        expect(await eu(sessao.token)).toBe(401);
    });
});
