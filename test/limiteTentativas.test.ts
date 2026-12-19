import { LimiteTentativas } from "../source/shared/seguranca/limiteTentativas";

describe("LimiteTentativas", () => {
    let agora = 0;
    const relogio = () => agora;

    beforeEach(() => {
        agora = 1_000_000;
    });

    it("bloqueia depois do máximo de falhas dentro da janela", () => {
        const limite = new LimiteTentativas(3, 60_000, relogio);
        limite.registrarFalha("a");
        limite.registrarFalha("a");
        expect(limite.segundosBloqueado("a")).toBe(0);
        limite.registrarFalha("a");
        expect(limite.segundosBloqueado("a")).toBe(60);
        expect(limite.segundosBloqueado("b")).toBe(0);
    });

    it("libera quando a janela da primeira falha passa", () => {
        const limite = new LimiteTentativas(2, 60_000, relogio);
        limite.registrarFalha("a");
        agora += 30_000;
        limite.registrarFalha("a");
        expect(limite.segundosBloqueado("a")).toBe(30);
        agora += 30_000;
        expect(limite.segundosBloqueado("a")).toBe(0);
    });

    it("limpar zera as falhas da chave", () => {
        const limite = new LimiteTentativas(1, 60_000, relogio);
        limite.registrarFalha("a");
        limite.limpar("a");
        expect(limite.segundosBloqueado("a")).toBe(0);
    });

    // Teste de invasão de 18/12/2026: e-mails gigantes no login ficavam presos na memória para sempre.
    it("chave enorme não fica guardada inteira, e segue contando como a mesma chave", () => {
        const limite = new LimiteTentativas(2, 60_000, relogio);
        const enorme = "a".repeat(2_000_000) + "|203.0.113.7";
        limite.registrarFalha(enorme);
        limite.registrarFalha(enorme);
        expect(limite.segundosBloqueado(enorme)).toBe(60);
        expect(limite.segundosBloqueado("a".repeat(2_000_000) + "|203.0.113.8")).toBe(0);
        const guardadas = [...(limite as any).falhas.keys()] as string[];
        expect(guardadas).toHaveLength(1);
        expect(guardadas[0].length).toBeLessThanOrEqual(128);
        limite.limpar(enorme);
        expect(limite.tamanho).toBe(0);
    });

    it("chave vencida sai da memória mesmo sem ser consultada de novo", () => {
        const limite = new LimiteTentativas(5, 60_000, relogio);
        for (let i = 0; i < 50; i++) limite.registrarFalha(`pessoa${i}@x|ip`);
        expect(limite.tamanho).toBe(50);
        agora += 61_000;
        limite.registrarFalha("outra|ip");
        expect(limite.tamanho).toBe(1);
    });

    it("desfazerFalha tira só a tentativa mais recente", () => {
        const limite = new LimiteTentativas(2, 1000);
        limite.registrarFalha("a");
        limite.registrarFalha("a");
        expect(limite.segundosBloqueado("a")).toBeGreaterThan(0);
        limite.desfazerFalha("a");
        expect(limite.segundosBloqueado("a")).toBe(0);
        limite.desfazerFalha("a");
        limite.desfazerFalha("a");
        expect(limite.tamanho).toBe(0);
    });
});
