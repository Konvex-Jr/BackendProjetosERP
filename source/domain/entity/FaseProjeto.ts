import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { CORES_COLUNA, CorColuna } from "../enum/ColunaProjeto";

export const MAX_NOME_FASE = 80;
export const MAX_ENTREGA_FASE = 300;

/**
 * Fase do cronograma de um projeto (sessão 33a). Valida só a própria fase: as regras do conjunto
 * (nomes únicos no projeto) ficam com quem grava a lista. A cor usa a mesma paleta das colunas.
 */
export default class FaseProjeto {
    readonly codigo: string;
    readonly nome: string;
    /** O que fica pronto no fim da fase. */
    readonly entrega: string | null;
    readonly cor: CorColuna;
    readonly ordem: number;

    constructor(nome: string, entrega: string | null, cor: CorColuna, ordem: number, codigo?: string) {
        this.codigo = codigo ?? uuid();
        this.nome = String(nome ?? "").trim();
        this.entrega = entrega == null ? null : String(entrega).trim() || null;
        this.cor = cor;
        this.ordem = ordem;

        if (this.nome.length < 1 || this.nome.length > MAX_NOME_FASE) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.NOME_INVALIDO(this.nome), "NOME_FASE_INVALIDO");
        }
        if (this.entrega !== null && this.entrega.length > MAX_ENTREGA_FASE) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.ENTREGA_LONGA(this.nome), "ENTREGA_FASE_LONGA");
        }
        if (!CORES_COLUNA.includes(cor)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.COR_INVALIDA(this.nome), "COR_FASE_INVALIDA");
        }
    }

    toJSON() {
        return { codigo: this.codigo, nome: this.nome, entrega: this.entrega, cor: this.cor, ordem: this.ordem };
    }
}
