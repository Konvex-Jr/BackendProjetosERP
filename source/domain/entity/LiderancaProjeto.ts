/**
 * Histórico de liderança de um projeto (sessão 35a, migração 039). Fim exclusivo: quem liderou até a troca em
 * 10/03 tem fim = 10/03. O projeto geral nunca tem liderança gravada (quem lidera vem dos períodos da área).
 */
export interface LiderancaProjeto {
    codigo: string;
    codigoProjeto: string;
    codigoUsuario: string;
    inicio: Date;
    fim: Date | null;
}

export interface MudancaLideranca {
    /** Liderança aberta a fechar com `fim = dia`. */
    fechar?: string;
    /** Liderança aberta que começou hoje: some em vez de virar uma de zero dias. */
    apagar?: string;
    /** Abre uma liderança nova com `inicio = dia`. */
    abrir?: string;
}

/** O que muda no histórico quando o líder gravado passa a ser `codigoLider` no dia `dia` (meia-noite UTC do dia). */
export function mudancaDeLideranca(aberta: LiderancaProjeto | null, codigoLider: string | null, dia: Date): MudancaLideranca {
    if ((aberta?.codigoUsuario ?? null) === codigoLider) return {};
    const mudanca: MudancaLideranca = {};
    if (aberta) {
        if (aberta.inicio.getTime() < dia.getTime()) mudanca.fechar = aberta.codigo;
        else mudanca.apagar = aberta.codigo;
    }
    if (codigoLider) mudanca.abrir = codigoLider;
    return mudanca;
}

/**
 * Dia em que a liderança aberta agora começa. Na criação, o líder lidera desde o início do projeto quando ele já
 * começou (projeto cadastrado depois de começar); nunca no futuro.
 */
export function diaDaLideranca(hoje: Date, criacao: boolean, dataInicio: Date): Date {
    if (!criacao) return hoje;
    const inicio = new Date(Date.UTC(dataInicio.getUTCFullYear(), dataInicio.getUTCMonth(), dataInicio.getUTCDate()));
    return inicio.getTime() < hoje.getTime() ? inicio : hoje;
}
