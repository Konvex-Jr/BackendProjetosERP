import PedidoPeriodo, { SituacaoPedido } from "../entity/PedidoPeriodo";

export interface DecisaoPedido {
    situacao: Exclude<SituacaoPedido, "pendente">;
    motivoRecusa: string | null;
    decididoPor: string;
    decididoEm: Date;
    /** O período criado na aprovação; nulo na recusa. */
    codigoPeriodo: string | null;
}

/** Pedidos de período feitos pela própria pessoa (sessão 34a). Nada que lê períodos passa por aqui. */
export default interface PedidoPeriodoRepositoryInterface {
    criar(pedido: PedidoPeriodo): Promise<PedidoPeriodo>;
    buscarPorCodigo(codigo: string): Promise<PedidoPeriodo | null>;
    /** Todos os pedidos da pessoa (qualquer situação), mais recentes primeiro. */
    listarDe(codigoUsuario: string): Promise<PedidoPeriodo[]>;
    /**
     * Lê o pedido travando a linha até o fim da transação (`FOR UPDATE`): duas decisões ao mesmo tempo ficam em
     * fila, e a segunda já lê o pedido decidido. Na memória só devolve o pedido.
     */
    travar(codigo: string): Promise<PedidoPeriodo | null>;
    decidir(codigo: string, decisao: DecisaoPedido): Promise<void>;
    /** Cancela o pedido; no banco, os avisos dele saem junto (ON DELETE CASCADE). */
    excluir(codigo: string): Promise<void>;
}
