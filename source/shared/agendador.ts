/** Rotina diária dentro da API (sessão 32b: limpeza da lixeira; a 32c acrescenta os e-mails). */
export interface TarefaAgendada {
    nome: string;
    executar(agora: Date): Promise<void>;
}

const DIA = 24 * 60 * 60 * 1000;
const ESPERA_INICIAL = 30_000;

/**
 * Roda cada tarefa 30 s depois de iniciar (a API já está de pé) e depois a cada 24 h. Os timers não seguram o
 * processo (`unref`). A mesma tarefa nunca roda duas vezes ao mesmo tempo; erro de uma vai ao log e não para as outras.
 * Uma instância só da API (é o caso da VPS): com várias, cada uma rodaria a rotina.
 */
export function iniciarAgendador(
    tarefas: TarefaAgendada[],
    opcoes: { intervaloMs?: number; agora?: () => Date; log?: (msg: string) => void } = {},
): { parar(): void; rodarAgora(): Promise<void> } {
    const intervalo = opcoes.intervaloMs ?? DIA;
    const agora = opcoes.agora ?? (() => new Date());
    const log = opcoes.log ?? ((msg: string) => console.error(msg));
    const emAndamento = new Map<string, Promise<void>>();

    const rodar = (t: TarefaAgendada): Promise<void> => {
        const atual = emAndamento.get(t.nome);
        if (atual) return atual;
        const execucao = (async () => {
            try {
                await t.executar(agora());
            } catch (erro: any) {
                log(`Agendador: a rotina "${t.nome}" falhou: ${erro?.message ?? erro}`);
            } finally {
                emAndamento.delete(t.nome);
            }
        })();
        emAndamento.set(t.nome, execucao);
        return execucao;
    };
    const rodarTodas = async () => {
        await Promise.all(tarefas.map(rodar));
    };

    let repeticao: ReturnType<typeof setInterval> | null = null;
    const inicio = setTimeout(() => {
        void rodarTodas();
        repeticao = setInterval(() => void rodarTodas(), intervalo);
        repeticao.unref?.();
    }, ESPERA_INICIAL);
    inicio.unref?.();

    return {
        parar() {
            clearTimeout(inicio);
            if (repeticao) clearInterval(repeticao);
        },
        rodarAgora: rodarTodas,
    };
}
