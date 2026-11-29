import { iniciarAgendador } from "../source/shared/agendador";

const DIA = 24 * 60 * 60 * 1000;

/** Sessão 32b: rotinas diárias dentro da API (limpeza da lixeira; a 32c reaproveita para os e-mails). */
describe("iniciarAgendador", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const esperar = async (ms: number) => {
        await jest.advanceTimersByTimeAsync(ms);
    };

    it("roda 30 s depois de iniciar e de novo a cada 24 h", async () => {
        const chamadas: Date[] = [];
        const agendador = iniciarAgendador([{ nome: "teste", executar: async (agora) => void chamadas.push(agora) }]);
        await esperar(29_000);
        expect(chamadas).toHaveLength(0);
        await esperar(1_000);
        expect(chamadas).toHaveLength(1);
        await esperar(DIA);
        expect(chamadas).toHaveLength(2);
        agendador.parar();
    });

    it("uma tarefa que lança vai para o log e não impede a outra", async () => {
        const log: string[] = [];
        let rodou = 0;
        const agendador = iniciarAgendador(
            [
                { nome: "quebra", executar: async () => Promise.reject(new Error("falhou")) },
                { nome: "segue", executar: async () => void rodou++ },
            ],
            { log: (m) => log.push(m) },
        );
        await agendador.rodarAgora();
        expect(rodou).toBe(1);
        expect(log.join("\n")).toContain("quebra");
        expect(log.join("\n")).toContain("falhou");
        agendador.parar();
    });

    it("não sobrepõe execução da mesma tarefa", async () => {
        let rodando = 0;
        let maximo = 0;
        let liberar!: () => void;
        const agendador = iniciarAgendador([
            {
                nome: "lenta",
                executar: async () => {
                    rodando++;
                    maximo = Math.max(maximo, rodando);
                    await new Promise<void>((r) => (liberar = r));
                    rodando--;
                },
            },
        ]);
        const primeira = agendador.rodarAgora();
        const segunda = agendador.rodarAgora();
        liberar();
        await Promise.all([primeira, segunda]);
        expect(maximo).toBe(1);
        agendador.parar();
    });

    it("parar cancela as próximas", async () => {
        let rodou = 0;
        const agendador = iniciarAgendador([{ nome: "x", executar: async () => void rodou++ }]);
        agendador.parar();
        await esperar(2 * DIA);
        expect(rodou).toBe(0);
    });
});
