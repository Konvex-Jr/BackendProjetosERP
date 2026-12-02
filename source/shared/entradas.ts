import { ErroValidacao } from "./erros/ErroValidacao";

// Leitores dos valores que chegam da API (corpo ou query string). Entrada inválida vira
// ErroValidacao (400) com o nome do campo, nunca um 500 lá na frente.

/**
 * Lê uma data vinda da API ("2026-10-29" ou ISO completo) como meia-noite UTC.
 * Vazio vira null; texto inválido gera erro de validação.
 */
export function lerData(valor: unknown, campo = "data"): Date | null {
    if (valor === undefined || valor === null || valor === "") return null;
    if (valor instanceof Date) return valor;
    const texto = String(valor);
    const soData = /^\d{4}-\d{2}-\d{2}$/.test(texto) ? `${texto}T00:00:00.000Z` : texto;
    const data = new Date(soData);
    // Dia que não existe ("2001-02-30"): o JavaScript rola para o mês seguinte em vez de recusar.
    const rolou = soData !== texto && !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) !== texto;
    if (Number.isNaN(data.getTime()) || rolou) {
        throw new ErroValidacao(`O campo ${campo} deve ser uma data válida.`, "DATA_INVALIDA");
    }
    // Descarta a hora: no sistema, data sem hora é sempre meia-noite UTC (ver conversoes.ts e PgConexao.ts).
    return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate()));
}

export function lerDataObrigatoria(valor: unknown, campo: string): Date {
    const data = lerData(valor, campo);
    if (!data) throw new ErroValidacao(`O campo ${campo} é obrigatório.`, "CAMPO_OBRIGATORIO");
    return data;
}

/** Lê uma lista enviada como array ou como texto separado por vírgulas (query string). */
export function lerLista(valor: unknown): string[] {
    if (valor === undefined || valor === null || valor === "") return [];
    const lista = Array.isArray(valor) ? valor : String(valor).split(",");
    return lista.map((item) => String(item).trim()).filter(Boolean);
}

/** Número vindo da API (aceita texto numérico da query string). Não exige inteiro, apesar do nome. */
export function lerInteiro(valor: unknown, campo: string): number | undefined {
    if (valor === undefined || valor === null || valor === "") return undefined;
    const numero = Number(valor);
    if (!Number.isFinite(numero)) {
        throw new ErroValidacao(`O campo ${campo} deve ser numérico.`, "NUMERO_INVALIDO");
    }
    // As colunas são inteiras (SMALLINT); um decimal viraria erro do banco (500) ou seria truncado.
    if (!Number.isInteger(numero)) {
        throw new ErroValidacao(`O campo ${campo} deve ser um número inteiro.`, "NUMERO_INVALIDO");
    }
    return numero;
}

/** Garante que o valor pertence a um enum; vazio vira undefined. */
export function lerEnum<T extends string>(valor: unknown, valores: Record<string, T>, campo: string): T | undefined {
    if (valor === undefined || valor === null || valor === "") return undefined;
    if (!Object.values(valores).includes(valor as T)) {
        throw new ErroValidacao(`Valor inválido para ${campo}: ${String(valor)}.`, "VALOR_INVALIDO");
    }
    return valor as T;
}

/** Booleano vindo da API; ausente vira undefined e qualquer outro tipo, 400 com o nome do campo. */
export function lerBooleano(valor: unknown, campo: string): boolean | undefined {
    if (valor === undefined || valor === null) return undefined;
    if (typeof valor !== "boolean") throw new ErroValidacao(`O campo ${campo} deve ser verdadeiro ou falso.`, "BOOLEANO_INVALIDO");
    return valor;
}
