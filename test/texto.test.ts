import { termoLike } from "../source/shared/texto";

// Teste de invasão de 18/12/2026: `%` e `_` digitados na busca de pessoas e de projetos viravam curingas do LIKE.
describe("termoLike", () => {
    it("envolve o texto em % para procurar em qualquer posição", () => {
        expect(termoLike("joao")).toBe("%joao%");
    });

    it("escapa %, _ e a própria barra, para procurarem o caractere digitado", () => {
        expect(termoLike("100%")).toBe("%100\\%%");
        expect(termoLike("a_b")).toBe("%a\\_b%");
        expect(termoLike("c\\d")).toBe("%c\\\\d%");
    });
});
