import { randomBytes } from "crypto";
import criarGoogleAgenda from "../source/infra/google/criarGoogleAgenda";
import GoogleAgendaReal from "../source/infra/google/GoogleAgendaReal";
import GoogleAgendaSimulada from "../source/infra/google/GoogleAgendaSimulada";
import { ErroGoogle } from "../source/domain/interfaces/GoogleAgendaInterface";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import { ESCOPO_AGENDA } from "../source/infra/google/eventoGoogle";

const VARIAVEIS = ["GOOGLE_SIMULADO", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_RETORNO_URL", "GOOGLE_CHAVE_TOKENS", "NODE_ENV"];
const guardado: Record<string, string | undefined> = {};

beforeEach(() => {
    for (const v of VARIAVEIS) {
        guardado[v] = process.env[v];
        delete process.env[v];
    }
});
afterEach(() => {
    for (const v of VARIAVEIS) {
        if (guardado[v] === undefined) delete process.env[v];
        else process.env[v] = guardado[v];
    }
});

const completo = () => ({
    GOOGLE_CLIENT_ID: "c",
    GOOGLE_CLIENT_SECRET: "s",
    GOOGLE_RETORNO_URL: "https://x/retorno",
    GOOGLE_CHAVE_TOKENS: randomBytes(32).toString("base64"),
});

describe("criarGoogleAgenda", () => {
    it("GOOGLE_SIMULADO=1 fora de produção devolve a simulada", () => {
        process.env.GOOGLE_SIMULADO = "1";
        expect(criarGoogleAgenda()).toBeInstanceOf(GoogleAgendaSimulada);
    });

    it("em produção ignora GOOGLE_SIMULADO", () => {
        Object.assign(process.env, { GOOGLE_SIMULADO: "1", NODE_ENV: "production" });
        const g = criarGoogleAgenda();
        expect(g).not.toBeInstanceOf(GoogleAgendaSimulada);
        expect(g.disponivel).toBe(false);
    });

    it("com as quatro variáveis devolve a real", () => {
        Object.assign(process.env, completo());
        const g = criarGoogleAgenda();
        expect(g).toBeInstanceOf(GoogleAgendaReal);
        expect(g.disponivel).toBe(true);
    });

    it("sem alguma variável, ou com chave inválida, devolve a desligada, que falha", async () => {
        for (const faltando of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_RETORNO_URL", "GOOGLE_CHAVE_TOKENS"]) {
            const env: Record<string, string> = completo();
            delete env[faltando];
            expect(criarGoogleAgenda(env).disponivel).toBe(false);
        }
        expect(criarGoogleAgenda({ ...completo(), GOOGLE_CHAVE_TOKENS: "curta" }).disponivel).toBe(false);
        const g = criarGoogleAgenda({});
        expect(() => g.urlConsentimento("e", "a@b.com")).toThrow(ErroGoogle);
        await expect(g.listar("t", "primary", new Date(), new Date(), 100)).rejects.toMatchObject({ tipo: "falhou" });
        await expect(g.revogar("r")).resolves.toBeUndefined();
    });

    it("a factory de memória expõe a simulada, substituível", () => {
        const factory = new MemoryRepositoryFactory();
        expect(factory.criarGoogleAgenda()).toBe(factory.googleAgenda);
        expect(factory.googleAgenda).toBeInstanceOf(GoogleAgendaSimulada);
        factory.googleAgenda = criarGoogleAgenda({});
        expect(factory.criarGoogleAgenda().disponivel).toBe(false);
    });
});

describe("GoogleAgendaSimulada", () => {
    const de = new Date("2026-12-01T00:00:00Z");
    const ate = new Date("2026-12-31T00:00:00Z");
    const dados = (id: string) => ({
        id,
        titulo: "Reunião",
        descricao: "",
        local: "",
        inicio: new Date("2026-12-10T13:00:00Z"),
        fim: new Date("2026-12-10T14:00:00Z"),
        convidados: ["b@k.com"],
        erpReuniao: "r1",
    });

    it("consentimento, código e renovação formam as chaves esperadas", async () => {
        const g = new GoogleAgendaSimulada("https://x/retorno");
        expect(g.urlConsentimento("est", "a@k.com")).toBe("https://x/retorno?state=est&code=sim:a%40k.com");
        expect(g.urlConsentimento("est", "a&b=c@k.com")).toBe("https://x/retorno?state=est&code=sim:a%26b%3Dc%40k.com");
        const r = await g.trocarCodigo("sim:A@k.com");
        expect(r).toEqual({
            email: "a@k.com",
            emailVerificado: true,
            dominio: "k.com",
            refreshToken: "refresh:a@k.com",
            escopos: [ESCOPO_AGENDA],
        });
        expect((await g.trocarCodigo("sim-sem-refresh:a@k.com")).refreshToken).toBeNull();
        expect((await g.trocarCodigo("sim-sem-escopo:a@k.com")).escopos).toEqual([]);
        // Conta comum (sem `hd`): o e-mail parece do domínio, mas o domínio volta vazio, como no real.
        expect(await g.trocarCodigo("sim-sem-hd:a@k.com")).toMatchObject({ email: "a@k.com", dominio: "" });
        expect((await g.renovar("refresh:a@k.com")).accessToken).toBe("acesso:a@k.com");
        await g.revogar("refresh:a@k.com");
        expect(g.revogados).toEqual(["refresh:a@k.com"]);
        await expect(g.renovar("refresh:a@k.com")).rejects.toMatchObject({ tipo: "reconectar" });
    });

    it("grava na agenda de quem tem a chave, atualiza sem duplicar e exclui", async () => {
        const g = new GoogleAgendaSimulada();
        await g.gravar("acesso:a@k.com", dados("e1"), true, 1000);
        expect(g.ultimoAvisar).toBe(true);
        await g.gravar("acesso:a@k.com", dados("e1"), false, 1000);
        expect(g.ultimoAvisar).toBe(false);
        expect(g.eventosDe("a@k.com")).toHaveLength(1);
        expect((await g.listar("acesso:a@k.com", "primary", de, ate, 1000)).eventos).toHaveLength(1);
        await g.excluir("acesso:a@k.com", "e1", 1000);
        await g.excluir("acesso:a@k.com", "e1", 1000);
        expect(g.eventosDe("a@k.com")).toHaveLength(0);
    });

    it("agenda de outra pessoa obedece ao compartilhamento", async () => {
        const g = new GoogleAgendaSimulada();
        await g.gravar("acesso:a@k.com", { ...dados("e1"), descricao: "Pauta", local: "Sala 2" }, false, 1000);
        const ver = () => g.listar("acesso:b@k.com", "a@k.com", de, ate, 1000);
        const [ocupado] = (await ver()).eventos;
        // Livre/ocupado: só horário e situação, como o Google devolve.
        expect(Object.keys(ocupado).sort()).toEqual(["end", "id", "start", "status"]);
        expect(ocupado).toMatchObject({ id: "e1" });
        g.compartilhamento.set("a@k.com", "detalhes");
        expect((await ver()).eventos[0]).toMatchObject({ summary: "Reunião", attendees: [{ email: "b@k.com" }] });
        g.compartilhamento.set("a@k.com", "nada");
        await expect(ver()).rejects.toMatchObject({ tipo: "sem_acesso" });
    });

    it("respeita o período pedido", async () => {
        const g = new GoogleAgendaSimulada();
        await g.gravar("acesso:a@k.com", dados("e1"), false, 1000);
        expect((await g.listar("acesso:a@k.com", "primary", new Date("2026-12-11T00:00:00Z"), ate, 1000)).eventos).toHaveLength(0);
    });

    it("o próprio e-mail passado no lugar de primary lista os próprios eventos, mas falha como agenda de outra pessoa", async () => {
        const g = new GoogleAgendaSimulada();
        await g.gravar("acesso:a@k.com", dados("e1"), false, 1000);
        expect((await g.listar("acesso:a@k.com", "a@k.com", de, ate, 1000)).eventos[0]).toMatchObject({ summary: "Reunião" });
        g.proximaFalha = "sem_acesso";
        await expect(g.listar("acesso:a@k.com", "a@k.com", de, ate, 1000)).rejects.toMatchObject({ tipo: "sem_acesso" });
    });

    it("proximaFalha vale uma vez; sem_acesso só na agenda de outra pessoa; atraso acima do limite falha", async () => {
        const g = new GoogleAgendaSimulada();
        g.proximaFalha = "sem_acesso";
        await expect(g.listar("acesso:a@k.com", "b@k.com", de, ate, 1000)).rejects.toMatchObject({ tipo: "sem_acesso" });
        await expect(g.listar("acesso:a@k.com", "primary", de, ate, 1000)).resolves.toBeDefined();
        // Na própria agenda, na gravação e no endereço de chaves, o real traduz 403/404 como `falhou`.
        g.proximaFalha = "sem_acesso";
        await expect(g.listar("acesso:a@k.com", "primary", de, ate, 1000)).rejects.toMatchObject({ tipo: "falhou" });
        g.proximaFalha = "sem_acesso";
        await expect(g.gravar("acesso:a@k.com", dados("e2"), false, 1000)).rejects.toMatchObject({ tipo: "falhou" });
        g.proximaFalha = "sem_acesso";
        await expect(g.renovar("refresh:a@k.com")).rejects.toMatchObject({ tipo: "falhou" });
        g.atrasoMs = 100;
        await expect(g.listar("acesso:a@k.com", "primary", de, ate, 20)).rejects.toMatchObject({ tipo: "falhou" });
    });

    it("em GOOGLE_SIMULADO=1 a conta nova nasce com dois eventos, um sem título", () => {
        process.env.GOOGLE_SIMULADO = "1";
        const eventos = new GoogleAgendaSimulada().eventosDe("novo@k.com");
        expect(eventos).toHaveLength(2);
        expect(eventos.filter((e) => !e.summary)).toHaveLength(1);
    });
});
