import { aniversarioDe, diaDeSaoPaulo, ehAniversarioEm, nascimentoValido } from "../source/domain/service/aniversario";

const em = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe("ehAniversarioEm", () => {
    it("dia e mês iguais, em qualquer ano", () => {
        expect(ehAniversarioEm(em("2001-03-15"), "2026-03-15")).toBe(true);
        expect(ehAniversarioEm(em("2001-03-15"), "2026-03-14")).toBe(false);
        expect(ehAniversarioEm(em("2001-03-15"), "2026-04-15")).toBe(false);
    });

    it("29/02 comemora em 28/02 nos anos comuns e só em 29/02 nos bissextos", () => {
        const nascimento = em("2000-02-29");
        expect(ehAniversarioEm(nascimento, "2027-02-28")).toBe(true);
        expect(ehAniversarioEm(nascimento, "2027-03-01")).toBe(false);
        expect(ehAniversarioEm(nascimento, "2028-02-28")).toBe(false);
        expect(ehAniversarioEm(nascimento, "2028-02-29")).toBe(true);
        // 2100 não é bissexto (divisível por 100 e não por 400).
        expect(ehAniversarioEm(nascimento, "2100-02-28")).toBe(true);
    });

    it("quem nasceu em 28/02 não ganha um segundo dia", () => {
        expect(ehAniversarioEm(em("2001-02-28"), "2028-02-28")).toBe(true);
        expect(ehAniversarioEm(em("2001-02-28"), "2028-02-29")).toBe(false);
    });
});

describe("diaDeSaoPaulo", () => {
    it("servidor em UTC, 22h30 de São Paulo: ainda é o dia de São Paulo", () => {
        expect(diaDeSaoPaulo(new Date("2026-12-03T01:30:00Z"))).toBe("2026-12-02");
        expect(diaDeSaoPaulo(new Date("2026-12-03T03:00:00Z"))).toBe("2026-12-03");
    });
});

describe("nascimentoValido", () => {
    const hoje = "2026-12-02";
    it("de 14 a 100 anos completos", () => {
        expect(nascimentoValido(em("2013-12-02"), hoje)).toBe(false); // 13 anos
        expect(nascimentoValido(em("2012-12-03"), hoje)).toBe(false); // faz 14 amanhã
        expect(nascimentoValido(em("2012-12-02"), hoje)).toBe(true); // faz 14 hoje
        expect(nascimentoValido(em("1926-12-02"), hoje)).toBe(true); // 100
        expect(nascimentoValido(em("1925-12-02"), hoje)).toBe(false); // 101
    });
    it("futuro e data inválida não valem", () => {
        expect(nascimentoValido(em("2027-01-01"), hoje)).toBe(false);
        expect(nascimentoValido(new Date("x"), hoje)).toBe(false);
    });
});

describe("aniversarioDe", () => {
    it("só mês e dia", () => {
        expect(aniversarioDe(em("2001-03-15"))).toBe("03-15");
        expect(aniversarioDe(null)).toBeNull();
    });
});
