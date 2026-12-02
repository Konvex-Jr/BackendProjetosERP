import { lerData, lerInteiro } from "../source/shared/entradas";
import { ErroValidacao } from "../source/shared/erros/ErroValidacao";

describe("lerInteiro", () => {
    it("aceita inteiros em número ou texto e trata vazio como ausente", () => {
        expect(lerInteiro(3, "ordem")).toBe(3);
        expect(lerInteiro("40", "alocacao")).toBe(40);
        expect(lerInteiro("", "ordem")).toBeUndefined();
    });

    it("recusa decimais com 400 dizendo o campo (revisão de 12/11/2026)", () => {
        expect(() => lerInteiro(1.5, "alocacao")).toThrow(ErroValidacao);
        expect(() => lerInteiro("1.5", "alocacao")).toThrow("O campo alocacao deve ser um número inteiro.");
        expect(() => lerInteiro("abc", "ordem")).toThrow("O campo ordem deve ser numérico.");
    });
});

describe("lerData", () => {
    it("lê data só e data com horário como o mesmo dia (meia-noite UTC)", () => {
        expect(lerData("2001-03-15")?.toISOString()).toBe("2001-03-15T00:00:00.000Z");
        expect(lerData("2001-03-15T15:00:00Z")?.toISOString()).toBe("2001-03-15T00:00:00.000Z");
        expect(lerData("")).toBeNull();
    });

    it("recusa dia que não existe em vez de rolar para o mês seguinte (revisão da 34a)", () => {
        expect(() => lerData("2001-02-30", "nascimento")).toThrow("O campo nascimento deve ser uma data válida.");
        expect(() => lerData("2003-02-29", "nascimento")).toThrow(ErroValidacao);
        expect(lerData("2004-02-29")?.toISOString()).toBe("2004-02-29T00:00:00.000Z");
    });
});
