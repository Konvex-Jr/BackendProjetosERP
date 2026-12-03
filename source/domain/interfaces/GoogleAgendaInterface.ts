/** Escopo da agenda pedido no consentimento; sem ele a conexão é recusada (`sem_permissao`). */
export const ESCOPO_AGENDA = "https://www.googleapis.com/auth/calendar.events";

export type FalhaGoogle = "reconectar" | "sem_acesso" | "falhou";

/** Só o tipo da falha: nunca carrega token, código nem corpo de resposta do Google. */
export class ErroGoogle extends Error {
    constructor(readonly tipo: FalhaGoogle) {
        super(`Google: ${tipo}`);
        this.name = "ErroGoogle";
    }
}

/** Campos usados de `events#resource` da API do Google Agenda. */
export interface EventoGoogleBruto {
    id?: string;
    status?: string;
    summary?: string;
    description?: string;
    location?: string;
    start?: { date?: string; dateTime?: string; timeZone?: string };
    end?: { date?: string; dateTime?: string; timeZone?: string };
    transparency?: string;
    htmlLink?: string;
    attendees?: { email?: string; responseStatus?: string }[];
    extendedProperties?: { private?: Record<string, string> };
}

export interface DadosEvento {
    id: string;
    titulo: string;
    descricao: string;
    local: string;
    inicio: Date;
    fim: Date;
    convidados: string[];
    erpReuniao: string;
}

export default interface GoogleAgendaInterface {
    readonly disponivel: boolean;
    urlConsentimento(estado: string, emailSugerido: string): string;
    trocarCodigo(code: string): Promise<{
        email: string;
        emailVerificado: boolean;
        dominio: string;
        refreshToken: string | null;
        escopos: string[];
    }>;
    renovar(refreshToken: string): Promise<{ accessToken: string; expiraEm: Date }>;
    /** Nunca lança. */
    revogar(refreshToken: string): Promise<void>;
    /**
     * `limiteMs` é o tempo total da chamada, somando todos os pedidos ao Google. A agenda própria é sempre
     * `"primary"`: qualquer outro valor (até o e-mail de quem tem a chave) conta como agenda de outra pessoa
     * ao traduzir falhas (403/404 = `sem_acesso`).
     */
    listar(
        accessToken: string,
        agenda: string,
        de: Date,
        ate: Date,
        limiteMs: number,
    ): Promise<{ eventos: EventoGoogleBruto[]; cortado: boolean }>;
    /** Insere; se o identificador já existe (409), atualiza com `status: confirmed` mantendo a resposta de quem já estava. */
    gravar(accessToken: string, evento: DadosEvento, avisar: boolean, limiteMs: number): Promise<void>;
    /** 404 e 410 contam como sucesso. */
    excluir(accessToken: string, id: string, limiteMs: number): Promise<void>;
}
