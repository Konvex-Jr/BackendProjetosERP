import StatusTarefa from "../enum/StatusTarefa";
import { noDia } from "./ocupacao";

/** Concluída há mais destes dias sai do quadro e das listas (usuário, 28/11; sessão 32b). Não é estado gravado. */
export const DIAS_PARA_ARQUIVAR = 14;
const DIA = 86_400_000;

export function arquivada(t: { status: StatusTarefa; dataConclusao: Date | null }, hoje: Date): boolean {
    if (t.status !== StatusTarefa.CONCLUIDA || !t.dataConclusao) return false;
    return noDia(t.dataConclusao).getTime() < noDia(hoje).getTime() - DIAS_PARA_ARQUIVAR * DIA;
}
