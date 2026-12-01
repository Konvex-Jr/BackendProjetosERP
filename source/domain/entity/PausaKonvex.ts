import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

export const MAX_NOME_PAUSA = 80;
export const TIPOS_PAUSA = ["feriado", "pausa"] as const;
export type TipoPausa = (typeof TIPOS_PAUSA)[number];

/** Feriado ou pausa da Konvex inteira (sessão 33a). Datas são dias (meia-noite UTC); o fim é inclusivo. */
export default class PausaKonvex {
    readonly codigo: string;
    readonly nome: string;
    readonly tipo: TipoPausa;
    readonly inicio: Date;
    readonly fim: Date;

    constructor(nome: string, tipo: string, inicio: Date, fim: Date, codigo?: string) {
        this.codigo = codigo ?? uuid();
        this.nome = String(nome ?? "").trim();
        this.tipo = tipo as TipoPausa;
        this.inicio = inicio;
        this.fim = fim;

        if (this.nome.length < 1 || this.nome.length > MAX_NOME_PAUSA) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.NOME_INVALIDO, "PAUSA_INVALIDA");
        }
        if (!TIPOS_PAUSA.includes(this.tipo)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.TIPO_INVALIDO, "PAUSA_INVALIDA");
        }
        if (this.fim.getTime() < this.inicio.getTime()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.FIM_ANTES_DO_INICIO(this.nome), "PAUSA_INVALIDA");
        }
    }

    toJSON() {
        return {
            codigo: this.codigo,
            nome: this.nome,
            tipo: this.tipo,
            inicio: this.inicio.toISOString().slice(0, 10),
            fim: this.fim.toISOString().slice(0, 10),
        };
    }
}
