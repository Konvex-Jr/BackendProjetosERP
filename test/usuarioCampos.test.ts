import Usuario, { DetalhesPessoa } from "../source/domain/entity/Usuario";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import { ehCursoValido } from "../source/domain/enum/Curso";
import SenioridadeUsuario from "../source/domain/entity/SenioridadeUsuario";
import { comPapel } from "./papel";

const senioridade = new SenioridadeUsuario("sen-1", "Pleno", 10);
const criar = (d: DetalhesPessoa = {}) =>
    comPapel(new Usuario("Ana", "ana@konvex.com.br", true, "hash", senioridade, "usr-ana", d), "membro");
const codigo = (f: () => unknown) => {
    try {
        f();
    } catch (e: any) {
        return e.codigo ?? e.code;
    }
    return null;
};

describe("campos novos da pessoa (25b)", () => {
    it("normaliza o e-mail pessoal", () => {
        expect(criar({ emailPessoal: "  Ana@Gmail.com " }).emailPessoal).toBe("ana@gmail.com");
    });
    it("rejeita e-mail pessoal inválido ou longo", () => {
        expect(codigo(() => criar({ emailPessoal: "ana@" }))).toBe("EMAIL_PESSOAL_INVALIDO");
        expect(codigo(() => criar({ emailPessoal: "a".repeat(245) + "@gmail.com" }))).toBe("EMAIL_PESSOAL_INVALIDO");
    });
    it("limita o motivo da saída a 500", () => {
        expect(codigo(() => criar({ motivoSaida: "x".repeat(501) }))).toBe("MOTIVO_SAIDA_LONGO");
        expect(criar({ motivoSaida: "x".repeat(500) }).motivoSaida).toHaveLength(500);
    });
    it("rejeita fimTrainee inválido", () => {
        expect(codigo(() => criar({ fimTrainee: new Date("x") }))).toBe("DATA_PESSOA_INVALIDA");
    });
    it("toJSON traz os campos", () => {
        const json = criar({ emailPessoal: "a@b.co", motivoSaida: "m", fimTrainee: new Date("2026-01-01") }).toJSON();
        expect(json).toMatchObject({ emailPessoal: "a@b.co" });
        expect(json.fimTrainee).toBeInstanceOf(Date);
    });
    // Teste de invasão de 18/12/2026: a pessoa vai embutida em equipes, responsáveis e autores.
    it("toJSON não leva o motivo da saída nem o valor por hora da senioridade", () => {
        const pessoa = criar({ motivoSaida: "m" });
        expect(pessoa.motivoSaida).toBe("m");
        const json = JSON.parse(JSON.stringify(pessoa));
        expect(json).not.toHaveProperty("motivoSaida");
        if (json.senioridade) expect(json.senioridade).not.toHaveProperty("valorHora");
    });
    it("status sem Alumni; cursos", () => {
        expect(Object.values(StatusPessoa)).toEqual(["ativo", "trainee", "inativo"]);
        expect(ehCursoValido("Engenharia Elétrica")).toBe(true);
        expect(ehCursoValido("Análise e Desenvolvimento de Sistemas")).toBe(true);
        expect(ehCursoValido("Eng. de Software")).toBe(false);
    });
});
