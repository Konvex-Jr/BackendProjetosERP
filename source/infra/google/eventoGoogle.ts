import { ESCOPO_AGENDA, EventoGoogleBruto, FalhaGoogle } from "../../domain/interfaces/GoogleAgendaInterface";
import { FUSO_KONVEX_HORAS } from "../../domain/enum/TipoCapacitacao";

export { ESCOPO_AGENDA };

const DIA_MS = 86_400_000;
const MOTIVOS_DE_LIMITE = ["ratelimitexceeded", "userratelimitexceeded", "quotaexceeded", "dailylimitexceeded"];
const MOTIVOS_DE_ESCOPO = ["insufficientpermissions", "access_token_scope_insufficient"];

export interface ItemGoogle {
    tipo: "google";
    id: string | null;
    titulo: string | null;
    data: string;
    hora: string | null;
    duracaoMinutos: number | null;
    diaInteiro: boolean;
    link: string | null;
}

/** Identificador do evento no Google: o código da reunião sem hifens, em minúsculo. */
export function idDoEvento(codigoReuniao: string): string {
    return codigoReuniao.replace(/-/g, "").toLowerCase();
}

/** Parede de relógio de São Paulo (sem horário de verão) de um instante, como `AAAA-MM-DDTHH:mm`. */
function paredeEmSaoPaulo(instante: Date): string {
    return new Date(instante.getTime() + FUSO_KONVEX_HORAS * 3_600_000).toISOString().slice(0, 16);
}

function somarDias(dia: string, dias: number): string {
    return new Date(Date.parse(`${dia}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

/**
 * `idsDoErp`: identificadores (`idDoEvento`) das reuniões do ERP que a agenda já mostra. A marca
 * `extendedProperties.private` só existe na cópia de quem criou; na agenda de cada convidado (e na leitura
 * só livre/ocupado) o evento vem sem ela, com o mesmo `id`. Por isso o descarte é pelos dois.
 */
export function itensDoGoogle(
    eventos: EventoGoogleBruto[],
    de: string,
    ate: string,
    opcoes: { propria: boolean; idsDoErp?: ReadonlySet<string> },
): ItemGoogle[] {
    const itens: ItemGoogle[] = [];
    for (const e of eventos) {
        if (e.status === "cancelled") continue;
        if (e.extendedProperties?.private?.erpReuniao) continue;
        if (e.id && opcoes.idsDoErp?.has(e.id)) continue;
        if (!opcoes.propria && e.transparency === "transparent") continue;
        const base = {
            tipo: "google" as const,
            id: e.id ?? null,
            titulo: e.summary?.trim() ? e.summary : null,
            link: opcoes.propria ? (e.htmlLink ?? null) : null,
        };
        if (e.start?.date) {
            const fim = e.end?.date && e.end.date > e.start.date ? e.end.date : somarDias(e.start.date, 1);
            for (let dia = e.start.date < de ? de : e.start.date; dia < fim && dia <= ate; dia = somarDias(dia, 1)) {
                itens.push({ ...base, data: dia, hora: null, duracaoMinutos: null, diaInteiro: true });
            }
            continue;
        }
        if (!e.start?.dateTime) continue;
        const inicio = new Date(e.start.dateTime);
        if (Number.isNaN(inicio.getTime())) continue;
        const [data, hora] = paredeEmSaoPaulo(inicio).split("T");
        if (data < de || data > ate) continue;
        const fim = e.end?.dateTime ? new Date(e.end.dateTime) : null;
        const duracao = fim && !Number.isNaN(fim.getTime()) ? Math.max(0, Math.round((fim.getTime() - inicio.getTime()) / 60_000)) : null;
        itens.push({ ...base, data, hora, duracaoMinutos: duracao, diaInteiro: false });
    }
    return itens;
}

function motivosDoCorpo(corpo: unknown): string[] {
    const erro = (corpo as { error?: unknown } | null)?.error;
    if (typeof erro === "string") return [erro.toLowerCase()];
    const lista = (erro as { errors?: { reason?: unknown }[] } | undefined)?.errors;
    return (lista ?? []).map((x) => String(x?.reason ?? "").toLowerCase());
}

/** Traduz a resposta de erro do Google nos três casos que o ERP distingue. */
export function falhaDoGoogle(status: number, corpo: unknown, contexto: "propria" | "terceiro" | "gravacao"): FalhaGoogle {
    const motivos = motivosDoCorpo(corpo);
    if (motivos.includes("invalid_grant")) return "reconectar";
    if (status === 401) return "reconectar";
    if (status === 403) {
        if (motivos.some((m) => MOTIVOS_DE_LIMITE.includes(m))) return "falhou";
        // Na agenda de outra pessoa, recusa por escopo é falta de acesso a ELA: tratar como `reconectar`
        // marcaria a conta de quem olha a cada consulta.
        if (contexto === "terceiro") return "sem_acesso";
        if (motivos.some((m) => MOTIVOS_DE_ESCOPO.includes(m))) return "reconectar";
        return "falhou";
    }
    if (status === 404 && contexto === "terceiro") return "sem_acesso";
    return "falhou";
}
