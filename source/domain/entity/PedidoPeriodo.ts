import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

export type SituacaoPedido = "pendente" | "aprovado" | "recusado";

export interface DadosPedidoPeriodo {
    codigo?: string;
    codigoUsuario: string;
    area: { codigo: string; nome: string };
    cargo: { codigo: string; nome: string; posicao: number } | null;
    inicio: Date;
    fim: Date;
    situacao?: SituacaoPedido;
    motivoRecusa?: string | null;
    criadoEm?: Date;
    decididoPor?: string | null;
    decididoEm?: Date | null;
    codigoPeriodo?: string | null;
}

/**
 * Pedido de inclusão de um período passado, feito pela própria pessoa (sessão 34a). NÃO é um período: vive em
 * tabela própria e nada que lê períodos (permissões, equipe do projeto geral, liderança, cargo exibido) o enxerga.
 * Aprovar cria o período de verdade e guarda o código dele em `codigoPeriodo`.
 * Intervalo semiaberto [inicio, fim), como no período; aqui o fim é obrigatório (só período já encerrado).
 */
export default class PedidoPeriodo {
    readonly codigo: string;
    readonly codigoUsuario: string;
    readonly area: { codigo: string; nome: string };
    readonly cargo: { codigo: string; nome: string; posicao: number } | null;
    readonly inicio: Date;
    readonly fim: Date;
    readonly situacao: SituacaoPedido;
    readonly motivoRecusa: string | null;
    readonly criadoEm: Date;
    readonly decididoPor: string | null;
    readonly decididoEm: Date | null;
    readonly codigoPeriodo: string | null;

    constructor(dados: DadosPedidoPeriodo) {
        this.codigo = dados.codigo ?? uuid();
        this.codigoUsuario = dados.codigoUsuario;
        this.area = { codigo: dados.area.codigo, nome: dados.area.nome };
        this.cargo = dados.cargo ? { codigo: dados.cargo.codigo, nome: dados.cargo.nome, posicao: dados.cargo.posicao } : null;
        this.inicio = dados.inicio;
        this.fim = dados.fim;
        this.situacao = dados.situacao ?? "pendente";
        this.motivoRecusa = dados.motivoRecusa ?? null;
        this.criadoEm = dados.criadoEm ?? new Date();
        this.decididoPor = dados.decididoPor ?? null;
        this.decididoEm = dados.decididoEm ?? null;
        this.codigoPeriodo = dados.codigoPeriodo ?? null;
        if (!(this.fim instanceof Date) || !(this.inicio instanceof Date) || this.fim.getTime() <= this.inicio.getTime()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.PERIODO.FIM_NAO_DEPOIS_DO_INICIO, "FIM_NAO_DEPOIS_DO_INICIO");
        }
    }

    get pendente(): boolean {
        return this.situacao === "pendente";
    }
}
