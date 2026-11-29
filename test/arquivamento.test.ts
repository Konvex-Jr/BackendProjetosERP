import StatusTarefa from "../source/domain/enum/StatusTarefa";
import { DIAS_PARA_ARQUIVAR, arquivada } from "../source/domain/service/arquivamento";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const HOJE = d("2026-11-28");

/** Sessão 32b: concluída há mais de 14 dias sai do quadro e das listas (sem estado gravado). */
describe("arquivada", () => {
    it("são 14 dias", () => expect(DIAS_PARA_ARQUIVAR).toBe(14));

    it("concluída há exatamente 14 dias ainda aparece", () => {
        expect(arquivada({ status: StatusTarefa.CONCLUIDA, dataConclusao: d("2026-11-14") }, HOJE)).toBe(false);
    });

    it("concluída há 15 dias está arquivada", () => {
        expect(arquivada({ status: StatusTarefa.CONCLUIDA, dataConclusao: d("2026-11-13") }, HOJE)).toBe(true);
    });

    it("data de conclusão com hora da tela conta no dia", () => {
        expect(arquivada({ status: StatusTarefa.CONCLUIDA, dataConclusao: new Date("2026-11-14T15:00:00Z") }, HOJE)).toBe(false);
        expect(
            arquivada(
                { status: StatusTarefa.CONCLUIDA, dataConclusao: new Date("2026-11-13T15:00:00Z") },
                new Date("2026-11-28T15:00:00Z"),
            ),
        ).toBe(true);
    });

    it("aberta ou em análise nunca está arquivada", () => {
        expect(arquivada({ status: StatusTarefa.PENDENTE, dataConclusao: null }, HOJE)).toBe(false);
        expect(arquivada({ status: StatusTarefa.ANALISE, dataConclusao: null }, HOJE)).toBe(false);
    });
});
