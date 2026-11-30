import type RotinaExecucaoRepositoryInterface from "../domain/interfaces/RotinaExecucaoRepositoryInterface";
import { diaNoFuso, FUSO_SISTEMA } from "./datas";

/**
 * Rotina dentro da API. `aCada` (ms) roda quando já passou esse tempo desde a última execução;
 * `diariaAs` (hora de São Paulo, 0 a 23) roda uma vez por dia, a partir dessa hora.
 */
export type TarefaAgendada =
    | { nome: string; aCada: number; executar(agora: Date): Promise<void> }
    | { nome: string; diariaAs: number; executar(agora: Date): Promise<void> };

const ESPERA_INICIAL = 30_000;
const VERIFICAR_A_CADA = 60_000;
/** Folga do intervalo: o timer atrasa alguns ms, e `aCada` igual à verificação não pode pular uma volta. */
const FOLGA = 1_000;

const formatoHora = new Intl.DateTimeFormat("en-GB", { timeZone: FUSO_SISTEMA, hour: "2-digit", hourCycle: "h23" });
const horaNoFuso = (instante: Date): number => Number(formatoHora.format(instante));

/**
 * Verifica as tarefas 30 s depois de iniciar (a API já está de pé) e depois a cada `verificarACada` (60 s).
 * A diária roda quando a hora de São Paulo já passou de `diariaAs` e o dia ainda não foi registrado em
 * `rotinas` (sobrevive a reinício; sem `rotinas`, guarda o dia só em memória). O dia só é gravado se a rotina
 * terminar sem erro; com erro, tenta de novo na próxima verificação. A mesma tarefa nunca roda duas vezes ao
 * mesmo tempo; erro de uma vai ao log e não para as outras. Os timers não seguram o processo (`unref`).
 * Uma instância só da API (é o caso da VPS): com várias, cada uma rodaria a rotina.
 */
export function iniciarAgendador(
    tarefas: TarefaAgendada[],
    opcoes: {
        agora?: () => Date;
        log?: (msg: string) => void;
        rotinas?: RotinaExecucaoRepositoryInterface;
        verificarACada?: number;
    } = {},
): { parar(): void; rodarAgora(): Promise<void> } {
    const relogio = opcoes.agora ?? (() => new Date());
    const log = opcoes.log ?? ((msg: string) => console.error(msg));
    const verificarACada = opcoes.verificarACada ?? VERIFICAR_A_CADA;
    const emAndamento = new Map<string, Promise<void>>();
    const ultimaPorIntervalo = new Map<string, number>();
    const diaEmMemoria = new Map<string, Date>();

    const ultimoDia = async (nome: string) => (opcoes.rotinas ? opcoes.rotinas.ultimoDia(nome) : (diaEmMemoria.get(nome) ?? null));
    const registrarDia = async (nome: string, dia: Date) => {
        if (opcoes.rotinas) await opcoes.rotinas.registrar(nome, dia);
        else diaEmMemoria.set(nome, dia);
    };

    /** Decide se a tarefa está na hora; devolve a ação de sucesso (gravar o marco) ou null. */
    const devida = async (t: TarefaAgendada, agora: Date): Promise<(() => Promise<void>) | null> => {
        if ("aCada" in t) {
            const ultima = ultimaPorIntervalo.get(t.nome);
            if (ultima !== undefined && agora.getTime() - ultima < t.aCada - FOLGA) return null;
            return async () => void ultimaPorIntervalo.set(t.nome, agora.getTime());
        }
        if (horaNoFuso(agora) < t.diariaAs) return null;
        const dia = diaNoFuso(agora);
        const ultimo = await ultimoDia(t.nome);
        if (ultimo && ultimo.getTime() >= dia.getTime()) return null;
        return () => registrarDia(t.nome, dia);
    };

    const rodar = (t: TarefaAgendada): Promise<void> => {
        const atual = emAndamento.get(t.nome);
        if (atual) return atual;
        const execucao = (async () => {
            try {
                const agora = relogio();
                const marcar = await devida(t, agora);
                if (!marcar) return;
                // Intervalo conta desde o início, também quando falha (não repete a cada verificação em loop).
                if ("aCada" in t) await marcar();
                await t.executar(agora);
                if (!("aCada" in t)) await marcar();
            } catch (erro: any) {
                log(`Agendador: a rotina "${t.nome}" falhou: ${erro?.message ?? erro}`);
            } finally {
                emAndamento.delete(t.nome);
            }
        })();
        emAndamento.set(t.nome, execucao);
        return execucao;
    };
    const verificarTodas = async () => {
        await Promise.all(tarefas.map(rodar));
    };

    let repeticao: ReturnType<typeof setInterval> | null = null;
    const inicio = setTimeout(() => {
        void verificarTodas();
        repeticao = setInterval(() => void verificarTodas(), verificarACada);
        repeticao.unref?.();
    }, ESPERA_INICIAL);
    inicio.unref?.();

    return {
        parar() {
            clearTimeout(inicio);
            if (repeticao) clearInterval(repeticao);
        },
        rodarAgora: verificarTodas,
    };
}
