import GoogleAgendaInterface, { DadosEvento, ErroGoogle, EventoGoogleBruto } from "../../domain/interfaces/GoogleAgendaInterface";
import { FUSO_SISTEMA } from "../../shared/datas";
import { ESCOPO_AGENDA, falhaDoGoogle } from "./eventoGoogle";

const URL_CONSENTIMENTO = "https://accounts.google.com/o/oauth2/v2/auth";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const URL_REVOGAR = "https://oauth2.googleapis.com/revoke";
const URL_AGENDAS = "https://www.googleapis.com/calendar/v3/calendars";
const POR_PAGINA = 250;
const MAXIMO_DE_EVENTOS = 1000;
const LIMITE_DAS_CHAVES_MS = 8000;

export interface ConfigGoogle {
    clientId: string;
    clientSecret: string;
    retornoUrl: string;
    /** Domínio aceito (`hd` do consentimento). */
    dominio: string;
}

interface Resposta {
    status: number;
    corpo: unknown;
}

/**
 * Google Agenda de verdade (`fetch`). Nenhuma mensagem de erro leva token, código, segredo ou corpo de
 * resposta: o que sobe é só `ErroGoogle` com o tipo.
 */
export default class GoogleAgendaReal implements GoogleAgendaInterface {
    readonly disponivel = true;

    constructor(private readonly config: ConfigGoogle) {}

    urlConsentimento(estado: string, emailSugerido: string): string {
        const url = new URL(URL_CONSENTIMENTO);
        const p = url.searchParams;
        p.set("client_id", this.config.clientId);
        p.set("redirect_uri", this.config.retornoUrl);
        p.set("response_type", "code");
        p.set("scope", ["openid", "email", ESCOPO_AGENDA].join(" "));
        p.set("access_type", "offline");
        p.set("prompt", "consent");
        p.set("hd", this.config.dominio);
        p.set("login_hint", emailSugerido);
        p.set("state", estado);
        return url.toString();
    }

    async trocarCodigo(code: string) {
        const r = await this.pedirChave({ grant_type: "authorization_code", code, redirect_uri: this.config.retornoUrl });
        const corpo = r.corpo as { id_token?: unknown; refresh_token?: unknown; scope?: unknown } | null;
        if (typeof corpo?.id_token !== "string") throw new ErroGoogle("falhou");
        const dados = this.lerIdToken(corpo.id_token);
        return {
            email: String(dados.email ?? "").toLowerCase(),
            emailVerificado: dados.email_verified === true || dados.email_verified === "true",
            dominio: typeof dados.hd === "string" ? dados.hd.toLowerCase() : "",
            refreshToken: typeof corpo.refresh_token === "string" && corpo.refresh_token ? corpo.refresh_token : null,
            escopos: typeof corpo.scope === "string" ? corpo.scope.split(" ").filter(Boolean) : [],
        };
    }

    async renovar(refreshToken: string) {
        const r = await this.pedirChave({ grant_type: "refresh_token", refresh_token: refreshToken });
        const corpo = r.corpo as { access_token?: unknown; expires_in?: unknown } | null;
        if (typeof corpo?.access_token !== "string") throw new ErroGoogle("falhou");
        const segundos = Number(corpo.expires_in) || 3600;
        return { accessToken: corpo.access_token, expiraEm: new Date(Date.now() + segundos * 1000) };
    }

    async revogar(refreshToken: string): Promise<void> {
        try {
            await this.pedir(Date.now() + LIMITE_DAS_CHAVES_MS, URL_REVOGAR, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({ token: refreshToken }),
            });
        } catch {
            // Revogar é só uma tentativa: a conta some do ERP de qualquer jeito.
        }
    }

    async listar(accessToken: string, agenda: string, de: Date, ate: Date, limiteMs: number) {
        const prazo = Date.now() + limiteMs;
        const contexto = agenda === "primary" ? "propria" : "terceiro";
        const eventos: EventoGoogleBruto[] = [];
        let pagina: string | undefined;
        do {
            const url = new URL(`${URL_AGENDAS}/${encodeURIComponent(agenda)}/events`);
            url.searchParams.set("timeMin", de.toISOString());
            url.searchParams.set("timeMax", ate.toISOString());
            url.searchParams.set("singleEvents", "true");
            url.searchParams.set("orderBy", "startTime");
            url.searchParams.set("timeZone", FUSO_SISTEMA);
            url.searchParams.set("maxResults", String(POR_PAGINA));
            if (pagina) url.searchParams.set("pageToken", pagina);
            const r = await this.pedir(prazo, url.toString(), { headers: this.cabecalho(accessToken) });
            if (r.status !== 200) throw new ErroGoogle(falhaDoGoogle(r.status, r.corpo, contexto));
            const corpo = r.corpo as { items?: EventoGoogleBruto[]; nextPageToken?: string } | null;
            eventos.push(...(corpo?.items ?? []));
            pagina = corpo?.nextPageToken || undefined;
            if (pagina && eventos.length >= MAXIMO_DE_EVENTOS) return { eventos: eventos.slice(0, MAXIMO_DE_EVENTOS), cortado: true };
        } while (pagina);
        return { eventos, cortado: false };
    }

    async gravar(accessToken: string, evento: DadosEvento, avisar: boolean, limiteMs: number): Promise<void> {
        const prazo = Date.now() + limiteMs;
        const aviso = avisar ? "all" : "none";
        const base = `${URL_AGENDAS}/primary/events`;
        const campos = {
            summary: evento.titulo,
            description: evento.descricao,
            location: evento.local,
            start: { dateTime: evento.inicio.toISOString(), timeZone: FUSO_SISTEMA },
            end: { dateTime: evento.fim.toISOString(), timeZone: FUSO_SISTEMA },
            extendedProperties: { private: { erpReuniao: evento.erpReuniao } },
        };
        const insercao = await this.pedir(prazo, `${base}?sendUpdates=${aviso}`, {
            method: "POST",
            headers: { ...this.cabecalho(accessToken), "Content-Type": "application/json" },
            body: JSON.stringify({ id: evento.id, ...campos, attendees: evento.convidados.map((email) => ({ email })) }),
        });
        if (insercao.status >= 200 && insercao.status < 300) return;
        if (insercao.status !== 409) throw new ErroGoogle(falhaDoGoogle(insercao.status, insercao.corpo, "gravacao"));

        // O identificador já existe (editado, ou apagado no Google): lê quem já respondeu e atualiza.
        const url = `${base}/${encodeURIComponent(evento.id)}`;
        const atual = await this.pedir(prazo, url, { headers: this.cabecalho(accessToken) });
        if (atual.status !== 200) throw new ErroGoogle(falhaDoGoogle(atual.status, atual.corpo, "gravacao"));
        const respostas = new Map<string, string>();
        for (const a of (atual.corpo as EventoGoogleBruto | null)?.attendees ?? []) {
            if (a.email && a.responseStatus) respostas.set(a.email.toLowerCase(), a.responseStatus);
        }
        const attendees = evento.convidados.map((email) => {
            const responseStatus = respostas.get(email.toLowerCase());
            return responseStatus ? { email, responseStatus } : { email };
        });
        const atualizacao = await this.pedir(prazo, `${url}?sendUpdates=${aviso}`, {
            method: "PATCH",
            headers: { ...this.cabecalho(accessToken), "Content-Type": "application/json" },
            body: JSON.stringify({ ...campos, attendees, status: "confirmed" }),
        });
        if (atualizacao.status < 200 || atualizacao.status >= 300)
            throw new ErroGoogle(falhaDoGoogle(atualizacao.status, atualizacao.corpo, "gravacao"));
    }

    async excluir(accessToken: string, id: string, limiteMs: number): Promise<void> {
        const r = await this.pedir(Date.now() + limiteMs, `${URL_AGENDAS}/primary/events/${encodeURIComponent(id)}?sendUpdates=all`, {
            method: "DELETE",
            headers: this.cabecalho(accessToken),
        });
        if ((r.status >= 200 && r.status < 300) || r.status === 404 || r.status === 410) return;
        throw new ErroGoogle(falhaDoGoogle(r.status, r.corpo, "gravacao"));
    }

    private cabecalho(accessToken: string): Record<string, string> {
        return { Authorization: `Bearer ${accessToken}` };
    }

    /** Pedido ao endpoint de chaves; só `invalid_grant` pede reconexão, o resto é falha. */
    private async pedirChave(parametros: Record<string, string>): Promise<Resposta> {
        const r = await this.pedir(Date.now() + LIMITE_DAS_CHAVES_MS, URL_TOKEN, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: this.config.clientId, client_secret: this.config.clientSecret, ...parametros }),
        });
        if (r.status === 200) return r;
        const erro = (r.corpo as { error?: unknown } | null)?.error;
        throw new ErroGoogle(erro === "invalid_grant" ? "reconectar" : "falhou");
    }

    /** Um pedido dentro do prazo (instante em ms) que vale para a chamada toda. Rede e tempo esgotado = `falhou`. */
    private async pedir(prazo: number, url: string, init: RequestInit): Promise<Resposta> {
        const restante = prazo - Date.now();
        if (restante <= 0) throw new ErroGoogle("falhou");
        try {
            const resposta = await fetch(url, { ...init, signal: AbortSignal.timeout(restante) });
            const texto = await resposta.text();
            let corpo: unknown = null;
            try {
                corpo = texto ? JSON.parse(texto) : null;
            } catch {
                corpo = null;
            }
            return { status: resposta.status, corpo };
        } catch {
            throw new ErroGoogle("falhou");
        }
    }

    /** O `id_token` vem do Google por TLS: lê o conteúdo sem validar a assinatura, mas confere o `aud`. */
    private lerIdToken(idToken: string): Record<string, unknown> {
        let dados: Record<string, unknown>;
        try {
            dados = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
        } catch {
            throw new ErroGoogle("falhou");
        }
        if (!dados || dados.aud !== this.config.clientId) throw new ErroGoogle("falhou");
        return dados;
    }
}
