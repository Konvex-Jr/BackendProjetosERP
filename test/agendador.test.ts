import { iniciarAgendador } from "../source/shared/agendador";
import RotinaExecucaoRepositoryInterface from "../source/domain/interfaces/RotinaExecucaoRepositoryInterface";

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
        const agendador = iniciarAgendador([{ nome: "teste", aCada: DIA, executar: async (agora) => void chamadas.push(agora) }]);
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
                { nome: "quebra", aCada: 1, executar: async () => Promise.reject(new Error("falhou")) },
                { nome: "segue", aCada: 1, executar: async () => void rodou++ },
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
                aCada: 1,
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
        await esperar(0);
        liberar();
        await Promise.all([primeira, segunda]);
        expect(maximo).toBe(1);
        agendador.parar();
    });

    it("parar cancela as próximas", async () => {
        let rodou = 0;
        const agendador = iniciarAgendador([{ nome: "x", aCada: DIA, executar: async () => void rodou++ }]);
        agendador.parar();
        await esperar(2 * DIA);
        expect(rodou).toBe(0);
    });

    describe("com horário", () => {
        // 2026-12-01 09:59 UTC = 06:59 em São Paulo (UTC-3, sem horário de verão).
        const inicio = Date.UTC(2026, 11, 1, 9, 59, 0);
        const rotinasEmMemoria = (ultimo: Date | null = null) => {
            const gravados: Date[] = [];
            const rotinas: RotinaExecucaoRepositoryInterface = {
                ultimoDia: async () => ultimo,
                registrar: async (_nome, dia) => void gravados.push(dia),
            };
            return { rotinas, gravados };
        };
        const comRelogio = (instante: number) => {
            jest.setSystemTime(instante);
            return { agora: () => new Date() };
        };

        it("diária às 7 não roda às 6h59, roda na primeira verificação depois das 7h, uma vez e grava o dia", async () => {
            jest.setSystemTime(inicio);
            const { rotinas, gravados } = rotinasEmMemoria();
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "d", diariaAs: 7, executar: async () => void rodou++ }], {
                ...comRelogio(inicio),
                rotinas,
            });
            await esperar(30_000); // primeira verificação, 06:59:30
            expect(rodou).toBe(0);
            await esperar(60_000); // 07:00:30
            expect(rodou).toBe(1);
            expect(gravados.map((d) => d.toISOString())).toEqual(["2026-12-01T00:00:00.000Z"]);
            agendador.parar();
        });

        it("sem registro de hoje, uma vez rodada não repete nas verificações seguintes", async () => {
            jest.setSystemTime(inicio);
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "d", diariaAs: 7, executar: async () => void rodou++ }], comRelogio(inicio));
            await esperar(60_000);
            await esperar(5 * 60_000);
            expect(rodou).toBe(1);
            agendador.parar();
        });

        it("reinício às 10h com registro de hoje não roda", async () => {
            const dez = Date.UTC(2026, 11, 1, 13, 0, 0);
            jest.setSystemTime(dez);
            const { rotinas } = rotinasEmMemoria(new Date("2026-12-01T00:00:00.000Z"));
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "d", diariaAs: 7, executar: async () => void rodou++ }], {
                ...comRelogio(dez),
                rotinas,
            });
            await esperar(2 * 60_000);
            expect(rodou).toBe(0);
            agendador.parar();
        });

        it("reinício às 10h sem registro de hoje roda", async () => {
            const dez = Date.UTC(2026, 11, 1, 13, 0, 0);
            jest.setSystemTime(dez);
            const { rotinas, gravados } = rotinasEmMemoria(new Date("2026-11-30T00:00:00.000Z"));
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "d", diariaAs: 7, executar: async () => void rodou++ }], {
                ...comRelogio(dez),
                rotinas,
            });
            await esperar(30_000);
            expect(rodou).toBe(1);
            expect(gravados).toHaveLength(1);
            agendador.parar();
        });

        it("erro não grava o dia e tenta na próxima verificação", async () => {
            const dez = Date.UTC(2026, 11, 1, 13, 0, 0);
            jest.setSystemTime(dez);
            const { rotinas, gravados } = rotinasEmMemoria();
            let tentativas = 0;
            const log: string[] = [];
            const agendador = iniciarAgendador(
                [
                    {
                        nome: "d",
                        diariaAs: 7,
                        executar: async () => {
                            if (++tentativas === 1) throw new Error("caiu");
                        },
                    },
                ],
                { ...comRelogio(dez), rotinas, log: (m) => log.push(m) },
            );
            await esperar(30_000);
            expect(tentativas).toBe(1);
            expect(gravados).toHaveLength(0);
            expect(log.join("\n")).toContain("caiu");
            await esperar(60_000);
            expect(tentativas).toBe(2);
            expect(gravados).toHaveLength(1);
            agendador.parar();
        });

        it("intervalo de 60 s roda a cada verificação", async () => {
            jest.setSystemTime(inicio);
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "e", aCada: 60_000, executar: async () => void rodou++ }], comRelogio(inicio));
            await esperar(30_000);
            expect(rodou).toBe(1);
            await esperar(60_000);
            expect(rodou).toBe(2);
            await esperar(60_000);
            expect(rodou).toBe(3);
            agendador.parar();
        });

        it("intervalo não pula a volta quando o timer chega alguns ms antes", async () => {
            const instantes = [0, 59_995, 119_990].map((ms) => new Date(inicio + ms));
            let i = 0;
            let rodou = 0;
            const agendador = iniciarAgendador([{ nome: "e", aCada: 60_000, executar: async () => void rodou++ }], {
                agora: () => instantes[i++],
            });
            await agendador.rodarAgora();
            await agendador.rodarAgora();
            await agendador.rodarAgora();
            expect(rodou).toBe(3);
            agendador.parar();
        });
    });
});
