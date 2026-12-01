import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

export type TipoRequisito = "RF" | "RNF" | "RN" | "AC";
/** Na ordem de exibição. */
export const TIPOS_REQUISITO: TipoRequisito[] = ["RF", "RNF", "RN", "AC"];
export const MAX_TEXTO_REQUISITO = 1000;

/**
 * Requisito do projeto (sessão 33b). O código exibido é o tipo mais o número com dois dígitos no mínimo (RF01).
 * O tipo não muda depois de criado (o código não pode mudar); só o texto se edita.
 */
export default class RequisitoProjeto {
    readonly codigo: string;
    readonly codigoProjeto: string;
    readonly tipo: TipoRequisito;
    readonly numero: number;
    readonly texto: string;

    constructor(codigoProjeto: string, tipo: string, numero: number, texto: string, codigo?: string) {
        if (!TIPOS_REQUISITO.includes(tipo as TipoRequisito)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.TIPO_INVALIDO(String(tipo ?? "")), "REQUISITO_TIPO_INVALIDO");
        }
        const limpo = typeof texto === "string" ? texto.trim() : "";
        if (limpo.length < 1 || limpo.length > MAX_TEXTO_REQUISITO) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.TEXTO_INVALIDO, "REQUISITO_TEXTO_INVALIDO");
        }
        this.codigo = codigo ?? uuid();
        this.codigoProjeto = codigoProjeto;
        this.tipo = tipo as TipoRequisito;
        this.numero = numero;
        this.texto = limpo;
    }

    get rotulo(): string {
        return `${this.tipo}${String(this.numero).padStart(2, "0")}`;
    }

    comTexto(texto: string): RequisitoProjeto {
        return new RequisitoProjeto(this.codigoProjeto, this.tipo, this.numero, texto, this.codigo);
    }

    toJSON() {
        return {
            codigo: this.codigo,
            codigoProjeto: this.codigoProjeto,
            tipo: this.tipo,
            numero: this.numero,
            texto: this.texto,
            rotulo: this.rotulo,
        };
    }
}

/** Ordem de exibição: tipo (RF, RNF, RN, AC), depois número. */
export const ordemRequisitos = (a: RequisitoProjeto, b: RequisitoProjeto) =>
    TIPOS_REQUISITO.indexOf(a.tipo) - TIPOS_REQUISITO.indexOf(b.tipo) || a.numero - b.numero;
