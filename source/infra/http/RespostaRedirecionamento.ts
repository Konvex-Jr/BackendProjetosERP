/**
 * Resposta que manda o navegador para outro endereço: 302 com `Location` e sem cache (sessão 34b, volta do
 * consentimento do Google). Quem cria monta o endereço a partir da configuração, nunca do pedido.
 */
export default class RespostaRedirecionamento {
    constructor(readonly destino: string) {}
}
