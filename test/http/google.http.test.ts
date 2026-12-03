import Usuario from "../../source/domain/entity/Usuario";
import GoogleAgendaSimulada from "../../source/infra/google/GoogleAgendaSimulada";
import { GoogleAgendaIndisponivel } from "../../source/infra/google/criarGoogleAgenda";
import { decifrar } from "../../source/shared/seguranca/cifra";
import { acessoDe, esquecerTodosAcessos } from "../../source/useCases/google/acessoGoogle";
import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

const CHAVE = Buffer.alloc(32, 7).toString("base64");
const APP = "https://erp.exemplo.test";
const VARIAVEIS = ["GOOGLE_CHAVE_TOKENS", "APP_URL", "EMAIL_DOMINIO"] as const;

/** Sessão 34b: conectar e desconectar a conta Google (B4). */
describe("Conexão com o Google (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let google: GoogleAgendaSimulada;
    const antes: Record<string, string | undefined> = {};

    beforeAll(() => {
        for (const v of VARIAVEIS) antes[v] = process.env[v];
        process.env.GOOGLE_CHAVE_TOKENS = CHAVE;
        process.env.APP_URL = `${APP}/`;
        process.env.EMAIL_DOMINIO = "konvex.com.br";
    });

    afterAll(() => {
        for (const v of VARIAVEIS) {
            if (antes[v] === undefined) delete process.env[v];
            else process.env[v] = antes[v];
        }
    });

    beforeEach(async () => {
        esquecerTodosAcessos();
        ctx = await criarContexto();
        google = new GoogleAgendaSimulada("http://api.test/google/retorno");
        ctx.factory.googleAgenda = google;
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => {
        await servidor.fechar();
    });

    const situacao = async (usuario: Usuario = ctx.membro) => (await servidor.chamar("get", "/google/situacao", { usuario })).corpo;
    const conta = () => ctx.factory.criarGoogleContaRepository().buscar(ctx.membro.codigo);

    /** Pede o consentimento e devolve o `state` do endereço. */
    const pedirEstado = async (usuario: Usuario = ctx.membro) => {
        const r = await servidor.chamar("post", "/google/conectar", { usuario, corpo: {} });
        expect(r.status).toBe(200);
        return { url: r.corpo.url as string, estado: new URL(r.corpo.url).searchParams.get("state")! };
    };

    /** Chama o retorno sem seguir o redirecionamento. */
    const voltar = async (parametros: Record<string, string>) => {
        const r = await fetch(`${servidor.base}/google/retorno?${new URLSearchParams(parametros)}`, { redirect: "manual" });
        return { status: r.status, destino: r.headers.get("location") ?? "", cache: r.headers.get("cache-control"), corpo: await r.text() };
    };
    const motivo = (destino: string) => {
        expect(destino.startsWith(`${APP}/#/perfil?google=`)).toBe(true);
        return destino.slice(`${APP}/#/perfil?google=`.length);
    };

    it("situação inicial: disponível e desconectado", async () => {
        expect(await situacao()).toEqual({ disponivel: true, conectado: false, email: null, precisaReconectar: false });
    });

    it("conecta pelo consentimento: 302 para o perfil com ok, chave cifrada no banco", async () => {
        const { url, estado } = await pedirEstado();
        expect(url).toContain(`code=sim:${encodeURIComponent(ctx.membro.email)}`);
        const r = await voltar({ state: estado, code: `sim:${ctx.membro.email}` });
        expect(r.status).toBe(302);
        expect(r.cache).toBe("no-store");
        expect(r.destino).toBe(`${APP}/#/perfil?google=ok`);
        expect(await situacao()).toEqual({ disponivel: true, conectado: true, email: ctx.membro.email, precisaReconectar: false });
        const gravada = (await conta())!;
        expect(gravada.refreshToken).not.toContain("refresh:");
        expect(decifrar(gravada.refreshToken, CHAVE, ctx.membro.codigo)).toBe(`refresh:${ctx.membro.email}`);
        // A chave cifrada só serve na linha da própria pessoa.
        expect(() => decifrar(gravada.refreshToken, CHAVE, ctx.gerente.codigo)).toThrow();
        expect(await acessoDe(ctx.factory, ctx.membro.codigo)).toEqual({
            situacao: "ok",
            accessToken: `acesso:${ctx.membro.email}`,
            email: ctx.membro.email,
        });
    });

    it("o mesmo estado não serve duas vezes; a conta não muda", async () => {
        const { estado } = await pedirEstado();
        await voltar({ state: estado, code: `sim:${ctx.membro.email}` });
        const antesDeReusar = await conta();
        const r = await voltar({ state: estado, code: `sim:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("expirado");
        expect(await conta()).toEqual(antesDeReusar);
    });

    it("conta Google de outra pessoa do domínio: outra_conta, nada gravado e nada revogado", async () => {
        const { estado } = await pedirEstado();
        const r = await voltar({ state: estado, code: "sim:outra@konvex.com.br" });
        expect(motivo(r.destino)).toBe("outra_conta");
        expect(await conta()).toBeNull();
        expect(google.revogados).toEqual([]);
    });

    it("colega já conectado e a pessoa consente com a conta dele por engano: a conexão do colega fica intacta", async () => {
        await voltar({ state: (await pedirEstado(ctx.gerente)).estado, code: `sim:${ctx.gerente.email}` });
        const contas = ctx.factory.criarGoogleContaRepository();
        const doColega = await contas.buscar(ctx.gerente.codigo);
        expect(doColega).not.toBeNull();
        const r = await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.gerente.email}` });
        expect(motivo(r.destino)).toBe("outra_conta");
        expect(await conta()).toBeNull();
        expect(await contas.buscar(ctx.gerente.codigo)).toEqual(doColega);
        expect(google.revogados).not.toContain(`refresh:${ctx.gerente.email}`);
        expect(google.revogados).toEqual([]);
        expect((await acessoDe(ctx.factory, ctx.gerente.codigo)).situacao).toBe("ok");
    });

    it("estado de outra pessoa com o e-mail dela: outra_conta para quem pediu", async () => {
        const { estado } = await pedirEstado(ctx.gerente);
        const r = await voltar({ state: estado, code: `sim:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("outra_conta");
        expect(await conta()).toBeNull();
        expect(await ctx.factory.criarGoogleContaRepository().buscar(ctx.gerente.codigo)).toBeNull();
    });

    it("sem EMAIL_DOMINIO vale o domínio da Konvex, não o do e-mail de login", async () => {
        delete process.env.EMAIL_DOMINIO;
        try {
            const r = await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
            expect(motivo(r.destino)).toBe("fora_do_dominio");
            expect(await conta()).toBeNull();
        } finally {
            process.env.EMAIL_DOMINIO = "konvex.com.br";
        }
    });

    it("fora do domínio: Gmail e conta comum com o mesmo e-mail (sem hd)", async () => {
        let r = await voltar({ state: (await pedirEstado()).estado, code: "sim:x@gmail.com" });
        expect(motivo(r.destino)).toBe("fora_do_dominio");
        r = await voltar({ state: (await pedirEstado()).estado, code: `sim-sem-hd:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("fora_do_dominio");
        expect(await conta()).toBeNull();
        expect(google.revogados).toEqual(["refresh:x@gmail.com", `refresh:${ctx.membro.email}`]);
    });

    it("sem refresh token ou sem a permissão da agenda: sem_permissao", async () => {
        let r = await voltar({ state: (await pedirEstado()).estado, code: `sim-sem-refresh:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("sem_permissao");
        r = await voltar({ state: (await pedirEstado()).estado, code: `sim-sem-escopo:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("sem_permissao");
        expect(await conta()).toBeNull();
        expect(google.revogados).toEqual([]);
    });

    it("cancelado, sem estado, estado desconhecido e código que o Google recusa", async () => {
        const { estado } = await pedirEstado();
        expect(motivo((await voltar({ state: estado, error: "access_denied" })).destino)).toBe("cancelado");
        // O cancelamento gasta o estado.
        expect(motivo((await voltar({ state: estado, code: `sim:${ctx.membro.email}` })).destino)).toBe("expirado");
        expect(motivo((await voltar({ code: `sim:${ctx.membro.email}` })).destino)).toBe("expirado");
        expect(motivo((await voltar({ state: "inventado", code: `sim:${ctx.membro.email}` })).destino)).toBe("expirado");
        expect(motivo((await voltar({ state: (await pedirEstado()).estado, code: "codigo-ruim" })).destino)).toBe("falhou");
        expect(motivo((await voltar({ state: (await pedirEstado()).estado })).destino)).toBe("falhou");
        expect(await conta()).toBeNull();
    });

    it("pessoa do estado inativada antes do retorno: expirado", async () => {
        const { estado } = await pedirEstado();
        const r0 = await servidor.chamar("patch", `/usuarios/${ctx.membro.codigo}/status`, {
            usuario: ctx.gerente,
            corpo: { status: "inativo", motivoSaida: "Formou-se" },
        });
        expect(r0.status).toBe(200);
        const r = await voltar({ state: estado, code: `sim:${ctx.membro.email}` });
        expect(motivo(r.destino)).toBe("expirado");
        expect(await conta()).toBeNull();
    });

    it("exceção inesperada dentro do retorno ainda redireciona com falhou", async () => {
        const { estado } = await pedirEstado();
        google.trocarCodigo = async () => {
            throw new Error("detalhe técnico que não pode vazar");
        };
        const r = await voltar({ state: estado, code: "sim:qualquer" });
        expect(r.status).toBe(302);
        expect(motivo(r.destino)).toBe("falhou");
        expect(r.corpo).not.toContain("detalhe");
    });

    it("a URL do 302 nunca leva código, chave nem mensagem técnica", async () => {
        const destinos: string[] = [];
        const codigos = [`sim:${ctx.membro.email}`, "sim:outra@konvex.com.br", "sim:x@gmail.com", "codigo-ruim"];
        for (const code of codigos) destinos.push((await voltar({ state: (await pedirEstado()).estado, code })).destino);
        destinos.push((await voltar({ state: "x", code: "sim:a", error: "access_denied<script>" })).destino);
        for (const d of destinos) {
            expect(d).toMatch(/^https:\/\/erp\.exemplo\.test\/#\/perfil\?google=[a-z_]+$/);
            expect(d).not.toMatch(/sim|refresh|acesso|code|state|Google:/);
        }
    });

    it("o destino vem do APP_URL, nunca do pedido", async () => {
        const r = await fetch(`${servidor.base}/google/retorno?state=x&redirect=https://mal.test`, {
            redirect: "manual",
            headers: { Host: "mal.test", "X-Forwarded-Host": "mal.test" },
        });
        expect(r.headers.get("location")).toBe(`${APP}/#/perfil?google=expirado`);
    });

    it("retorno é público; situação, conectar e desconectar exigem login", async () => {
        expect((await voltar({})).status).toBe(302);
        expect((await servidor.chamar("get", "/google/situacao")).status).toBe(401);
        expect((await servidor.chamar("post", "/google/conectar", { corpo: {} })).status).toBe(401);
        expect((await servidor.chamar("delete", "/google/conexao")).status).toBe(401);
    });

    it("desconectar: 204, revoga no Google, esquece a chave de acesso; sem conta também 204", async () => {
        await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
        expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("ok");
        const r = await servidor.chamar("delete", "/google/conexao", { usuario: ctx.membro });
        expect(r.status).toBe(204);
        expect(await situacao()).toEqual({ disponivel: true, conectado: false, email: null, precisaReconectar: false });
        expect(google.revogados).toEqual([`refresh:${ctx.membro.email}`]);
        expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("desconectado");
        expect((await servidor.chamar("delete", "/google/conexao", { usuario: ctx.membro })).status).toBe(204);
    });

    it("renovação recusada pelo Google: reconectar, e a situação avisa", async () => {
        await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
        google.proximaFalha = "reconectar";
        expect(await acessoDe(ctx.factory, ctx.membro.codigo)).toEqual({ situacao: "reconectar", email: ctx.membro.email });
        expect((await situacao()).precisaReconectar).toBe(true);
        // Conectar de novo zera o aviso.
        await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
        expect((await situacao()).precisaReconectar).toBe(false);
        expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("ok");
    });

    it("chave de acesso fica em memória até perto de vencer (uma renovação só)", async () => {
        await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
        const renovar = jest.spyOn(google, "renovar");
        await acessoDe(ctx.factory, ctx.membro.codigo);
        await acessoDe(ctx.factory, ctx.membro.codigo);
        expect(renovar).toHaveBeenCalledTimes(1);
    });

    describe("saída e troca de e-mail apagam a conta", () => {
        const conectar = async () => {
            await voltar({ state: (await pedirEstado()).estado, code: `sim:${ctx.membro.email}` });
            expect(await conta()).not.toBeNull();
            await acessoDe(ctx.factory, ctx.membro.codigo);
        };

        it("PATCH de status para inativo", async () => {
            await conectar();
            const r = await servidor.chamar("patch", `/usuarios/${ctx.membro.codigo}/status`, {
                usuario: ctx.gerente,
                corpo: { status: "inativo", motivoSaida: "Formou-se" },
            });
            expect(r.status).toBe(200);
            expect(await conta()).toBeNull();
            expect(google.revogados).toEqual([`refresh:${ctx.membro.email}`]);
            expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("desconectado");
        });

        it("DELETE /usuarios/:codigo", async () => {
            await conectar();
            const r = await servidor.chamar("delete", `/usuarios/${ctx.membro.codigo}`, {
                usuario: ctx.gerente,
                corpo: { motivoSaida: "Formou-se" },
            });
            expect(r.status).toBe(200);
            expect(await conta()).toBeNull();
            expect(google.revogados).toEqual([`refresh:${ctx.membro.email}`]);
        });

        it("troca do e-mail de login; editar sem mudar o e-mail mantém a conta", async () => {
            await conectar();
            const mesmo = await servidor.chamar("put", `/usuarios/${ctx.membro.codigo}`, {
                usuario: ctx.gerente,
                corpo: { nome: "Ana Silva", email: ctx.membro.email.toUpperCase() },
            });
            expect(mesmo.status).toBe(200);
            expect(await conta()).not.toBeNull();
            const r = await servidor.chamar("put", `/usuarios/${ctx.membro.codigo}`, {
                usuario: ctx.gerente,
                corpo: { nome: "Ana Silva", email: "ana.nova@konvex.com.br" },
            });
            expect(r.status).toBe(200);
            expect(await conta()).toBeNull();
            expect(google.revogados).toEqual([`refresh:${ctx.membro.email}`]);
            expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("desconectado");
        });
    });

    describe("Google desligado no servidor", () => {
        it("situação disponivel false e conectar 409 GOOGLE_INDISPONIVEL", async () => {
            ctx.factory.googleAgenda = new GoogleAgendaIndisponivel();
            expect(await situacao()).toEqual({ disponivel: false, conectado: false, email: null, precisaReconectar: false });
            const r = await servidor.chamar("post", "/google/conectar", { usuario: ctx.membro, corpo: {} });
            expect([r.status, r.corpo.codigo]).toEqual([409, "GOOGLE_INDISPONIVEL"]);
            expect(r.corpo.message).not.toMatch(/GOOGLE_|client|secret/i);
            expect((await acessoDe(ctx.factory, ctx.membro.codigo)).situacao).toBe("indisponivel");
        });

        it("sem a chave de cifra válida também fica desligado", async () => {
            process.env.GOOGLE_CHAVE_TOKENS = "curta";
            try {
                expect((await situacao()).disponivel).toBe(false);
                expect((await servidor.chamar("post", "/google/conectar", { usuario: ctx.membro, corpo: {} })).status).toBe(409);
            } finally {
                process.env.GOOGLE_CHAVE_TOKENS = CHAVE;
            }
        });
    });
});
