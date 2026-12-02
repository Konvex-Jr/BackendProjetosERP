import GoogleAgendaReal from "../source/infra/google/GoogleAgendaReal";
import { DadosEvento, ErroGoogle } from "../source/domain/interfaces/GoogleAgendaInterface";
import { ESCOPO_AGENDA } from "../source/infra/google/eventoGoogle";

const config = {
    clientId: "cliente-1",
    clientSecret: "segredo-xyz",
    retornoUrl: "https://erp.exemplo.com/api/google/retorno",
    dominio: "konvexjr.com.br",
};
const TOKEN = "ya29.token-secreto";

const resposta = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

const evento: DadosEvento = {
    id: "3f2504e04f8941d39a0c0305e82c3301",
    titulo: "Alinhamento",
    descricao: "Pauta",
    local: "Sala 1",
    inicio: new Date("2026-12-10T13:00:00Z"),
    fim: new Date("2026-12-10T14:00:00Z"),
    convidados: ["ana@konvexjr.com.br", "novo@konvexjr.com.br"],
    erpReuniao: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
};

let fetchSpy: jest.SpyInstance;
const google = new GoogleAgendaReal(config);

beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());

const chamada = (n: number) => {
    const [url, init] = fetchSpy.mock.calls[n] as [string, RequestInit | undefined];
    return { url: String(url), metodo: init?.method ?? "GET", corpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined };
};

describe("GoogleAgendaReal", () => {
    it("urlConsentimento leva os parâmetros do consentimento", () => {
        const url = new URL(google.urlConsentimento("est-1", "ana@konvexjr.com.br"));
        expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
        const p = url.searchParams;
        expect(p.get("access_type")).toBe("offline");
        expect(p.get("prompt")).toBe("consent");
        expect(p.get("hd")).toBe("konvexjr.com.br");
        expect(p.get("login_hint")).toBe("ana@konvexjr.com.br");
        expect(p.get("state")).toBe("est-1");
        expect(p.get("redirect_uri")).toBe(config.retornoUrl);
        expect(p.get("client_id")).toBe("cliente-1");
        expect(p.get("response_type")).toBe("code");
        expect(p.get("scope")?.split(" ")).toEqual(["openid", "email", ESCOPO_AGENDA]);
    });

    it("trocarCodigo lê o id_token e confere o aud", async () => {
        fetchSpy.mockResolvedValueOnce(
            resposta(200, {
                id_token: jwt({ aud: "cliente-1", email: "ana@konvexjr.com.br", email_verified: true, hd: "konvexjr.com.br" }),
                refresh_token: "1//r",
                scope: `openid email ${ESCOPO_AGENDA}`,
            }),
        );
        await expect(google.trocarCodigo("codigo")).resolves.toEqual({
            email: "ana@konvexjr.com.br",
            emailVerificado: true,
            dominio: "konvexjr.com.br",
            refreshToken: "1//r",
            escopos: ["openid", "email", ESCOPO_AGENDA],
        });
    });

    it("trocarCodigo sem hd devolve domínio vazio e sem refresh devolve null", async () => {
        fetchSpy.mockResolvedValueOnce(
            resposta(200, { id_token: jwt({ aud: "cliente-1", email: "a@gmail.com", email_verified: true }), scope: "openid email" }),
        );
        const r = await google.trocarCodigo("codigo");
        expect(r).toMatchObject({ dominio: "", refreshToken: null });
    });

    it("trocarCodigo com aud de outro cliente falha", async () => {
        fetchSpy.mockResolvedValueOnce(
            resposta(200, { id_token: jwt({ aud: "outro", email: "a@x.com", email_verified: true }), scope: "openid" }),
        );
        await expect(google.trocarCodigo("codigo")).rejects.toMatchObject({ tipo: "falhou" });
    });

    it("trocarCodigo com invalid_grant pede reconexão", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(400, { error: "invalid_grant" }));
        await expect(google.trocarCodigo("codigo")).rejects.toMatchObject({ tipo: "reconectar" });
    });

    it("renovar devolve o acesso e a validade", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(200, { access_token: TOKEN, expires_in: 3600 }));
        const antes = Date.now();
        const r = await google.renovar("1//r");
        expect(r.accessToken).toBe(TOKEN);
        expect(r.expiraEm.getTime()).toBeGreaterThanOrEqual(antes + 3_600_000 - 1000);
        expect(chamada(0).url).toBe("https://oauth2.googleapis.com/token");
    });

    it("renovar com invalid_grant lança reconectar", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(400, { error: "invalid_grant" }));
        await expect(google.renovar("1//r")).rejects.toEqual(new ErroGoogle("reconectar"));
    });

    it("revogar nunca lança", async () => {
        fetchSpy.mockRejectedValueOnce(new Error("rede"));
        await expect(google.revogar("1//r")).resolves.toBeUndefined();
        expect(chamada(0).url).toBe("https://oauth2.googleapis.com/revoke");
    });

    it("listar segue nextPageToken e codifica o calendarId", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(200, { items: [{ id: "a" }, { id: "b" }], nextPageToken: "p2" }));
        fetchSpy.mockResolvedValueOnce(resposta(200, { items: [{ id: "c" }] }));
        const r = await google.listar(
            TOKEN,
            "ana@konvexjr.com.br",
            new Date("2026-12-01T03:00:00Z"),
            new Date("2026-12-08T03:00:00Z"),
            5000,
        );
        expect(r).toEqual({ eventos: [{ id: "a" }, { id: "b" }, { id: "c" }], cortado: false });
        const primeira = new URL(chamada(0).url);
        expect(primeira.pathname).toBe("/calendar/v3/calendars/ana%40konvexjr.com.br/events");
        expect(primeira.searchParams.get("singleEvents")).toBe("true");
        expect(primeira.searchParams.get("orderBy")).toBe("startTime");
        expect(primeira.searchParams.get("maxResults")).toBe("250");
        expect(primeira.searchParams.get("timeZone")).toBe("America/Sao_Paulo");
        expect(primeira.searchParams.get("timeMin")).toBe("2026-12-01T03:00:00.000Z");
        expect(new URL(chamada(1).url).searchParams.get("pageToken")).toBe("p2");
    });

    it("listar corta em 1000 eventos e avisa", async () => {
        const pagina = () => resposta(200, { items: Array.from({ length: 250 }, (_, i) => ({ id: String(i) })), nextPageToken: "mais" });
        fetchSpy.mockImplementation(async () => pagina());
        const r = await google.listar(TOKEN, "primary", new Date(), new Date(), 5000);
        expect(r.eventos).toHaveLength(1000);
        expect(r.cortado).toBe(true);
        expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it("listar de agenda alheia com 404 é sem_acesso e de agenda própria é falhou", async () => {
        fetchSpy.mockImplementation(async () => resposta(404, { error: { errors: [{ reason: "notFound" }] } }));
        await expect(google.listar(TOKEN, "outra@konvexjr.com.br", new Date(), new Date(), 5000)).rejects.toMatchObject({
            tipo: "sem_acesso",
        });
        await expect(google.listar(TOKEN, "primary", new Date(), new Date(), 5000)).rejects.toMatchObject({ tipo: "falhou" });
    });

    it("gravar insere com sendUpdates e a marca da reunião", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(200, {}));
        await google.gravar(TOKEN, evento, true, 5000);
        const c = chamada(0);
        expect(c.metodo).toBe("POST");
        expect(new URL(c.url).searchParams.get("sendUpdates")).toBe("all");
        expect(c.corpo).toMatchObject({
            id: evento.id,
            summary: "Alinhamento",
            start: { dateTime: "2026-12-10T13:00:00.000Z", timeZone: "America/Sao_Paulo" },
            extendedProperties: { private: { erpReuniao: evento.erpReuniao } },
            attendees: [{ email: "ana@konvexjr.com.br" }, { email: "novo@konvexjr.com.br" }],
        });
    });

    it("gravar com 409 lê o evento e faz PATCH com status confirmed, mantendo responseStatus", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(409, { error: { errors: [{ reason: "duplicate" }] } }));
        fetchSpy.mockResolvedValueOnce(
            resposta(200, {
                attendees: [
                    { email: "Ana@konvexjr.com.br", responseStatus: "accepted" },
                    { email: "saiu@x.com", responseStatus: "declined" },
                ],
            }),
        );
        fetchSpy.mockResolvedValueOnce(resposta(200, {}));
        await google.gravar(TOKEN, evento, false, 5000);
        expect(chamada(1).metodo).toBe("GET");
        expect(chamada(1).url).toContain(`/events/${evento.id}`);
        const patch = chamada(2);
        expect(patch.metodo).toBe("PATCH");
        expect(new URL(patch.url).searchParams.get("sendUpdates")).toBe("none");
        expect(patch.corpo.status).toBe("confirmed");
        expect(patch.corpo.attendees).toEqual([
            { email: "ana@konvexjr.com.br", responseStatus: "accepted" },
            { email: "novo@konvexjr.com.br" },
        ]);
    });

    it("excluir com 410 e 404 não lança; outro erro lança", async () => {
        fetchSpy.mockResolvedValueOnce(resposta(410, {}));
        await expect(google.excluir(TOKEN, "id1", 5000)).resolves.toBeUndefined();
        fetchSpy.mockResolvedValueOnce(resposta(404, {}));
        await expect(google.excluir(TOKEN, "id1", 5000)).resolves.toBeUndefined();
        fetchSpy.mockResolvedValueOnce(resposta(500, {}));
        await expect(google.excluir(TOKEN, "id1", 5000)).rejects.toMatchObject({ tipo: "falhou" });
        expect(new URL(chamada(0).url).searchParams.get("sendUpdates")).toBe("all");
    });

    it("resposta que passa de limiteMs lança falhou", async () => {
        fetchSpy.mockImplementation(
            (_url, init) =>
                new Promise((_resolve, rejeitar) => {
                    (init as RequestInit).signal?.addEventListener("abort", () => rejeitar(new DOMException("aborted", "TimeoutError")));
                }),
        );
        await expect(google.listar(TOKEN, "primary", new Date(), new Date(), 30)).rejects.toEqual(new ErroGoogle("falhou"));
    });

    it("o limite vale para a chamada toda, não por pedido", async () => {
        fetchSpy.mockImplementation(
            (_url, init) =>
                new Promise((resolver, rejeitar) => {
                    const t = setTimeout(() => resolver(resposta(200, { items: [], nextPageToken: "mais" })), 20);
                    (init as RequestInit).signal?.addEventListener("abort", () => {
                        clearTimeout(t);
                        rejeitar(new DOMException("aborted", "TimeoutError"));
                    });
                }),
        );
        await expect(google.listar(TOKEN, "primary", new Date(), new Date(), 50)).rejects.toMatchObject({ tipo: "falhou" });
        expect(fetchSpy.mock.calls.length).toBeLessThan(4);
    });

    it("nenhuma mensagem de erro contém token, código ou segredo", async () => {
        const falhas: unknown[] = [];
        fetchSpy.mockImplementation(async () => resposta(500, { error: { message: `vazou ${TOKEN}` } }));
        for (const chamar of [
            () => google.listar(TOKEN, "primary", new Date(), new Date(), 5000),
            () => google.gravar(TOKEN, evento, true, 5000),
            () => google.excluir(TOKEN, "id", 5000),
            () => google.renovar("1//refresh-secreto"),
            () => google.trocarCodigo("codigo-secreto"),
        ]) {
            await chamar().catch((e) => falhas.push(e));
        }
        fetchSpy.mockRejectedValue(new Error(`rede ${TOKEN}`));
        await google.listar(TOKEN, "primary", new Date(), new Date(), 5000).catch((e) => falhas.push(e));
        expect(falhas).toHaveLength(6);
        for (const e of falhas) {
            expect(e).toBeInstanceOf(ErroGoogle);
            const texto = `${(e as Error).message} ${(e as Error).stack}`;
            for (const segredo of [TOKEN, "refresh-secreto", "codigo-secreto", config.clientSecret]) expect(texto).not.toContain(segredo);
        }
    });
});
