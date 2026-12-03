import GoogleAgendaInterface, {
    DadosEvento,
    ErroGoogle,
    EventoGoogleBruto,
    FalhaGoogle,
} from "../../domain/interfaces/GoogleAgendaInterface";
import { FUSO_KONVEX_HORAS } from "../../domain/enum/TipoCapacitacao";
import { hoje } from "../../shared/datas";
import { ESCOPO_AGENDA } from "./eventoGoogle";

export type Compartilhamento = "detalhes" | "ocupado" | "nada";

const EMAIL_PADRAO = "sim@konvexjr.com.br";
const DESLOCAMENTO = `${FUSO_KONVEX_HORAS < 0 ? "-" : "+"}${String(Math.abs(FUSO_KONVEX_HORAS)).padStart(2, "0")}:00`;

/**
 * Google em memória, para os testes e para o servidor de dev (`GOOGLE_SIMULADO=1`). Chaves emitidas:
 * `refresh:<e-mail>` e `acesso:<e-mail>`; a pessoa é sempre lida delas.
 * Códigos de consentimento: `sim:<e-mail>`, `sim-sem-refresh[:<e-mail>]`, `sim-sem-escopo[:<e-mail>]` e
 * `sim-sem-hd:<e-mail>` (conta comum, fora do Workspace: o Google não manda `hd`, e o domínio volta vazio).
 * Como o real, só `"primary"` é a agenda própria: qualquer outro valor (mesmo o e-mail de quem tem a chave)
 * é tratado como agenda de outra pessoa ao traduzir falhas.
 */
export default class GoogleAgendaSimulada implements GoogleAgendaInterface {
    readonly disponivel = true;

    /** Quanto de cada agenda a pessoa de fora enxerga (padrão `ocupado`). */
    readonly compartilhamento = new Map<string, Compartilhamento>();
    /** Faz só a próxima chamada falhar com este tipo (e limpa). */
    proximaFalha?: FalhaGoogle;
    /** Atraso de cada chamada; acima do `limiteMs` a chamada falha. */
    atrasoMs = 0;
    /** Último valor de `avisar` recebido em `gravar` ou `excluir` (`excluir` sempre avisa). */
    ultimoAvisar?: boolean;
    /** Refresh tokens revogados, na ordem. */
    readonly revogados: string[] = [];
    /** Chaves sem valor agora. Conectar de novo emite a mesma `refresh:<e-mail>`, que volta a valer (o real emite outra). */
    private readonly semValor = new Set<string>();

    private readonly agendas = new Map<string, EventoGoogleBruto[]>();

    constructor(private readonly retornoUrl = process.env.GOOGLE_RETORNO_URL || "http://localhost/google/retorno") {}

    /** Eventos da agenda de `email` (a lista é a guardada: mexer nela muda a agenda). */
    eventosDe(email: string): EventoGoogleBruto[] {
        const chave = email.toLowerCase();
        let lista = this.agendas.get(chave);
        if (!lista) {
            lista = process.env.GOOGLE_SIMULADO === "1" ? this.eventosDeExemplo() : [];
            this.agendas.set(chave, lista);
        }
        return lista;
    }

    urlConsentimento(estado: string, emailSugerido: string): string {
        return `${this.retornoUrl}?state=${encodeURIComponent(estado)}&code=sim:${encodeURIComponent(emailSugerido)}`;
    }

    async trocarCodigo(code: string) {
        await this.entrar(1000, "token");
        const m = /^(sim|sim-sem-refresh|sim-sem-escopo|sim-sem-hd)(?::(.+))?$/.exec(code);
        if (!m) throw new ErroGoogle("reconectar");
        const email = (m[2] ?? EMAIL_PADRAO).toLowerCase();
        this.eventosDe(email);
        this.semValor.delete(`refresh:${email}`);
        return {
            email,
            emailVerificado: true,
            // O real lê só o `hd` do id_token; conta do Workspace tem `hd` igual ao domínio do e-mail.
            dominio: m[1] === "sim-sem-hd" ? "" : (email.split("@")[1] ?? ""),
            refreshToken: m[1] === "sim-sem-refresh" ? null : `refresh:${email}`,
            escopos: m[1] === "sim-sem-escopo" ? [] : [ESCOPO_AGENDA],
        };
    }

    async renovar(refreshToken: string) {
        await this.entrar(1000, "token");
        if (!refreshToken.startsWith("refresh:") || this.semValor.has(refreshToken)) throw new ErroGoogle("reconectar");
        const email = refreshToken.slice("refresh:".length);
        this.eventosDe(email);
        return { accessToken: `acesso:${email}`, expiraEm: new Date(Date.now() + 3_600_000) };
    }

    async revogar(refreshToken: string): Promise<void> {
        this.revogados.push(refreshToken);
        this.semValor.add(refreshToken);
    }

    async listar(accessToken: string, agenda: string, de: Date, ate: Date, limiteMs: number) {
        await this.entrar(limiteMs, agenda === "primary" ? "propria" : "terceiro");
        const quem = this.quemE(accessToken);
        const dono = agenda === "primary" ? quem : agenda.toLowerCase();
        let eventos = this.eventosDe(dono);
        if (dono !== quem) {
            const nivel = this.compartilhamento.get(dono) ?? "ocupado";
            if (nivel === "nada") throw new ErroGoogle("sem_acesso");
            if (nivel === "ocupado") eventos = eventos.map(soOcupado);
        }
        const nesteIntervalo = eventos.filter((e) => {
            const inicio = instante(e.start);
            const fim = instante(e.end) ?? inicio;
            return inicio !== null && fim !== null && inicio < ate.getTime() && Math.max(fim, inicio + 1) > de.getTime();
        });
        return { eventos: nesteIntervalo.map((e) => structuredClone(e)), cortado: false };
    }

    async gravar(accessToken: string, evento: DadosEvento, avisar: boolean, limiteMs: number): Promise<void> {
        await this.entrar(limiteMs, "gravacao");
        const lista = this.eventosDe(this.quemE(accessToken));
        this.ultimoAvisar = avisar;
        const anterior = lista.find((e) => e.id === evento.id);
        const respostas = new Map((anterior?.attendees ?? []).map((a) => [a.email?.toLowerCase(), a.responseStatus]));
        const novo: EventoGoogleBruto = {
            id: evento.id,
            status: "confirmed",
            summary: evento.titulo,
            description: evento.descricao,
            location: evento.local,
            start: { dateTime: evento.inicio.toISOString() },
            end: { dateTime: evento.fim.toISOString() },
            htmlLink: `https://calendar.google.com/calendar/event?eid=${evento.id}`,
            attendees: evento.convidados.map((email) => {
                const responseStatus = respostas.get(email.toLowerCase());
                return responseStatus ? { email, responseStatus } : { email };
            }),
            extendedProperties: { private: { erpReuniao: evento.erpReuniao } },
        };
        if (anterior) Object.assign(anterior, novo);
        else lista.push(novo);
        // Como no Google: cada convidado recebe uma cópia com o mesmo `id`, sem a marca particular de quem criou.
        this.tirarCopias(evento.id, lista);
        const { extendedProperties: _marca, ...copia } = novo;
        for (const email of evento.convidados) this.eventosDe(email).push(structuredClone(copia));
    }

    async excluir(accessToken: string, id: string, limiteMs: number): Promise<void> {
        await this.entrar(limiteMs, "gravacao");
        const lista = this.eventosDe(this.quemE(accessToken));
        this.ultimoAvisar = true;
        const posicao = lista.findIndex((e) => e.id === id);
        if (posicao >= 0) lista.splice(posicao, 1);
        this.tirarCopias(id, lista);
    }

    /** Tira o evento `id` das agendas dos convidados (todas menos a de quem criou). */
    private tirarCopias(id: string, deQuemCriou: EventoGoogleBruto[]): void {
        for (const agenda of this.agendas.values()) {
            if (agenda === deQuemCriou) continue;
            for (let i = agenda.length - 1; i >= 0; i--) if (agenda[i].id === id) agenda.splice(i, 1);
        }
    }

    private quemE(accessToken: string): string {
        if (!accessToken.startsWith("acesso:")) throw new ErroGoogle("reconectar");
        return accessToken.slice("acesso:".length);
    }

    /**
     * Atraso e falha programados, como a rede de verdade. Como no real (`falhaDoGoogle`), `sem_acesso` só
     * existe na agenda de outra pessoa: na própria, na gravação e no endereço de chaves vira `falhou`.
     */
    private async entrar(limiteMs: number, contexto: "propria" | "terceiro" | "gravacao" | "token"): Promise<void> {
        if (this.atrasoMs > 0) {
            if (this.atrasoMs > limiteMs) {
                await new Promise((r) => setTimeout(r, limiteMs));
                throw new ErroGoogle("falhou");
            }
            await new Promise((r) => setTimeout(r, this.atrasoMs));
        }
        if (this.proximaFalha) {
            const tipo = this.proximaFalha;
            this.proximaFalha = undefined;
            throw new ErroGoogle(tipo === "sem_acesso" && contexto !== "terceiro" ? "falhou" : tipo);
        }
    }

    /** Dois eventos na semana atual: um com título e um particular, sem título. */
    private eventosDeExemplo(): EventoGoogleBruto[] {
        const dia = hoje().toISOString().slice(0, 10);
        const horario = (hora: string) => ({ dateTime: `${dia}T${hora}:00${DESLOCAMENTO}` });
        return [
            {
                id: "exemplo1",
                status: "confirmed",
                summary: "Alinhamento com o cliente (exemplo)",
                start: horario("10:00"),
                end: horario("11:00"),
                htmlLink: "https://calendar.google.com/calendar/event?eid=exemplo1",
            },
            {
                id: "exemplo2",
                status: "confirmed",
                start: horario("14:00"),
                end: horario("15:00"),
                htmlLink: "https://calendar.google.com/calendar/event?eid=exemplo2",
            },
        ];
    }
}

function instante(quando?: { date?: string; dateTime?: string }): number | null {
    if (quando?.dateTime) return Date.parse(quando.dateTime);
    if (quando?.date) return Date.parse(`${quando.date}T00:00:00${DESLOCAMENTO}`);
    return null;
}

/** O que o Google devolve de uma agenda que só mostra livre/ocupado: horário e situação, nada do conteúdo. */
function soOcupado(e: EventoGoogleBruto): EventoGoogleBruto {
    const { id, status, start, end, transparency } = e;
    const visto: EventoGoogleBruto = { id, status, start, end, transparency };
    for (const chave of Object.keys(visto) as (keyof EventoGoogleBruto)[]) if (visto[chave] === undefined) delete visto[chave];
    return visto;
}
