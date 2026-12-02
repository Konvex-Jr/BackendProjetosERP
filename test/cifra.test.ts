import { randomBytes } from "crypto";
import { cifrar, decifrar, chaveValida } from "../source/shared/seguranca/cifra";

const chave = () => randomBytes(32).toString("base64");

describe("cifra AES-256-GCM", () => {
    it("decifra o que cifrou", () => {
        const k = chave();
        const c = cifrar("1//refresh-token-secreto", k);
        expect(c.startsWith("v1.")).toBe(true);
        expect(c).not.toContain("refresh-token-secreto");
        expect(decifrar(c, k)).toBe("1//refresh-token-secreto");
    });

    it("dois cifrar do mesmo texto diferem (IV aleatório)", () => {
        const k = chave();
        expect(cifrar("igual", k)).not.toBe(cifrar("igual", k));
    });

    it("trocar um caractere do cifrado lança", () => {
        const k = chave();
        const partes = cifrar("texto", k).split(".");
        const dados = Buffer.from(partes[3], "base64");
        dados[0] ^= 1;
        partes[3] = dados.toString("base64");
        expect(() => decifrar(partes.join("."), k)).toThrow();
        const tag = cifrar("texto", k).split(".");
        const t = Buffer.from(tag[2], "base64");
        t[0] ^= 1;
        tag[2] = t.toString("base64");
        expect(() => decifrar(tag.join("."), k)).toThrow();
    });

    it("contexto: só decifra com o mesmo; sem contexto dos dois lados também vale", () => {
        const k = chave();
        const cifrado = cifrar("texto", k, "usr-a");
        expect(decifrar(cifrado, k, "usr-a")).toBe("texto");
        expect(() => decifrar(cifrado, k, "usr-b")).toThrow();
        expect(() => decifrar(cifrado, k)).toThrow();
        expect(() => decifrar(cifrar("texto", k), k, "usr-a")).toThrow();
    });

    it("tag encurtada lança", () => {
        const k = chave();
        const partes = cifrar("texto", k).split(".");
        partes[2] = Buffer.from(partes[2], "base64").subarray(0, 4).toString("base64");
        expect(() => decifrar(partes.join("."), k)).toThrow();
    });

    it("chave errada lança, sem vazar texto nem chave na mensagem", () => {
        const k = chave();
        const outra = chave();
        const c = cifrar("segredo-123", k);
        try {
            decifrar(c, outra);
            throw new Error("deveria lançar");
        } catch (e: any) {
            expect(e.message).not.toContain("segredo-123");
            expect(e.message).not.toContain(k);
            expect(e.message).not.toContain(outra);
        }
    });

    it("formato inválido lança", () => {
        expect(() => decifrar("lixo", chave())).toThrow();
    });

    it("chaveValida exige 32 bytes", () => {
        expect(chaveValida(chave())).toBe(true);
        expect(chaveValida(undefined)).toBe(false);
        expect(chaveValida("")).toBe(false);
        expect(chaveValida(randomBytes(16).toString("base64"))).toBe(false);
        expect(() => cifrar("x", randomBytes(16).toString("base64"))).toThrow();
    });
});
