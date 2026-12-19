import { ErroAplicacao } from "./ErroAplicacao";

/**
 * Tentativas demais num intervalo curto, como senhas erradas seguidas no login (HTTP 429). Com `esperaSegundos`,
 * a resposta leva o cabeçalho `Retry-After`, que ferramentas e navegadores entendem.
 */
export class ErroMuitasTentativas extends ErroAplicacao {
    constructor(
        mensagem: string,
        readonly esperaSegundos?: number,
    ) {
        super(mensagem, "MUITAS_TENTATIVAS", 429);
    }
}
