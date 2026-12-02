import { diaNoFuso } from "../../shared/datas";

/*
 * Aniversário (sessão 34a). As datas da pessoa são meia-noite UTC; o "dia" é sempre um texto AAAA-MM-DD
 * no fuso de São Paulo, para o servidor em UTC não virar o dia às 21h.
 */

/** Dia de São Paulo do instante informado, como `AAAA-MM-DD`. */
export function diaDeSaoPaulo(agora: Date = new Date()): string {
    return diaNoFuso(agora).toISOString().slice(0, 10);
}

const bissexto = (ano: number) => (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;

/** Mês e dia (`MM-DD`) do nascimento: é o que os outros veem, nunca o ano. */
export function aniversarioDe(nascimento: Date | null | undefined): string | null {
    return nascimento ? nascimento.toISOString().slice(5, 10) : null;
}

/** O dia (`AAAA-MM-DD`) é aniversário de quem nasceu em `nascimento`? Quem nasceu em 29/02 comemora em 28/02 nos anos comuns. */
export function ehAniversarioEm(nascimento: Date, dia: string): boolean {
    const mesDia = aniversarioDe(nascimento)!;
    const hoje = dia.slice(5, 10);
    if (mesDia === hoje) return true;
    return mesDia === "02-29" && hoje === "02-28" && !bissexto(Number(dia.slice(0, 4)));
}

/** Anos completos em `dia`. */
function idadeEm(nascimento: Date, dia: string): number {
    const anos = Number(dia.slice(0, 4)) - nascimento.getUTCFullYear();
    return dia.slice(5, 10) < aniversarioDe(nascimento)! ? anos - 1 : anos;
}

/** Data de nascimento aceita: no passado, de 14 a 100 anos completos em `hoje` (`AAAA-MM-DD`). */
export function nascimentoValido(nascimento: Date, hoje: string): boolean {
    if (Number.isNaN(nascimento.getTime())) return false;
    if (nascimento.toISOString().slice(0, 10) >= hoje) return false;
    const idade = idadeEm(nascimento, hoje);
    return idade >= 14 && idade <= 100;
}
