import { randomUUID } from "crypto";

export type TipoSugestao = "problema" | "melhoria";
export const TIPOS_SUGESTAO: readonly TipoSugestao[] = ["problema", "melhoria"];
export const TEXTO_SUGESTAO_MAXIMO = 2000;
export const TELA_SUGESTAO_MAXIMO = 200;
export const SUGESTOES_POR_DIA = 20;

/**
 * Sessão 29b: problema ou sugestão de melhoria enviado pelo Dash. `autorNome` é copiado no envio para a lista
 * seguir mostrando quem mandou depois que a pessoa sai ou é excluída (`usuarioCodigo` vira nulo).
 */
export default class Sugestao {
    constructor(
        readonly usuarioCodigo: string | null,
        readonly autorNome: string,
        readonly tipo: TipoSugestao,
        readonly texto: string,
        readonly tela: string,
        readonly criadaEm: Date = new Date(),
        readonly codigo: string = randomUUID(),
    ) {}

    toJSON() {
        return {
            codigo: this.codigo,
            tipo: this.tipo,
            texto: this.texto,
            tela: this.tela,
            autorNome: this.autorNome,
            criadaEm: this.criadaEm.toISOString(),
        };
    }
}
