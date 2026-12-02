import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * AES-256-GCM. Saída: "v1.<iv>.<tag>.<dados>", tudo em base64. A chave vem de quem chama (32 bytes em base64).
 * `contexto` (opcional) é dado associado: não vai na saída, mas só decifra quem passar o mesmo. Com o código
 * do dono, um valor copiado para a linha de outra pessoa não decifra.
 */
const VERSAO = "v1";
const TAMANHO_CHAVE = 32;
const TAMANHO_IV = 12;
const TAMANHO_TAG = 16;

function lerChave(chaveBase64: string): Buffer {
    const chave = Buffer.from(chaveBase64 ?? "", "base64");
    if (chave.length !== TAMANHO_CHAVE) throw new Error("Chave de cifra inválida: precisa ter 32 bytes em base64.");
    return chave;
}

export function chaveValida(chaveBase64: string | undefined): boolean {
    return !!chaveBase64 && Buffer.from(chaveBase64, "base64").length === TAMANHO_CHAVE;
}

export function cifrar(texto: string, chaveBase64: string, contexto = ""): string {
    const iv = randomBytes(TAMANHO_IV);
    const cifra = createCipheriv("aes-256-gcm", lerChave(chaveBase64), iv, { authTagLength: TAMANHO_TAG });
    cifra.setAAD(Buffer.from(contexto, "utf8"));
    const dados = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
    return [VERSAO, iv.toString("base64"), cifra.getAuthTag().toString("base64"), dados.toString("base64")].join(".");
}

/** Lança Error se o valor foi alterado, está mal formado, a chave é outra ou o contexto é outro. A mensagem nunca traz texto nem chave. */
export function decifrar(cifrado: string, chaveBase64: string, contexto = ""): string {
    const partes = (cifrado ?? "").split(".");
    if (partes.length !== 4 || partes[0] !== VERSAO) throw new Error("Valor cifrado inválido.");
    try {
        const decifra = createDecipheriv("aes-256-gcm", lerChave(chaveBase64), Buffer.from(partes[1], "base64"), {
            authTagLength: TAMANHO_TAG,
        });
        decifra.setAuthTag(Buffer.from(partes[2], "base64"));
        decifra.setAAD(Buffer.from(contexto, "utf8"));
        return Buffer.concat([decifra.update(Buffer.from(partes[3], "base64")), decifra.final()]).toString("utf8");
    } catch {
        throw new Error("Não foi possível decifrar o valor: adulterado ou chave errada.");
    }
}
