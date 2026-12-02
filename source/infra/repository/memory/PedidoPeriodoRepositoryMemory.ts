import PedidoPeriodo from "../../../domain/entity/PedidoPeriodo";
import PedidoPeriodoRepositoryInterface, { DecisaoPedido } from "../../../domain/interfaces/PedidoPeriodoRepositoryInterface";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";

export default class PedidoPeriodoRepositoryMemory implements PedidoPeriodoRepositoryInterface {
    private pedidos: PedidoPeriodo[] = [];

    async criar(pedido: PedidoPeriodo): Promise<PedidoPeriodo> {
        this.pedidos.push(pedido);
        return pedido;
    }

    async buscarPorCodigo(codigo: string): Promise<PedidoPeriodo | null> {
        return this.pedidos.find((p) => p.codigo === codigo) ?? null;
    }

    async listarDe(codigoUsuario: string): Promise<PedidoPeriodo[]> {
        return (
            this.pedidos
                .map((p, i) => ({ p, i }))
                .filter(({ p }) => p.codigoUsuario === codigoUsuario)
                // Mesmo milissegundo: o gravado depois vem primeiro.
                .sort((a, b) => b.p.criadoEm.getTime() - a.p.criadoEm.getTime() || b.i - a.i)
                .map(({ p }) => p)
        );
    }

    async travar(codigo: string): Promise<PedidoPeriodo | null> {
        return this.buscarPorCodigo(codigo);
    }

    async decidir(codigo: string, decisao: DecisaoPedido): Promise<void> {
        const indice = this.pedidos.findIndex((p) => p.codigo === codigo);
        if (indice === -1) throw new ErroNaoEncontrado("Pedido não encontrado.");
        this.pedidos[indice] = new PedidoPeriodo({ ...this.pedidos[indice], ...decisao });
    }

    async excluir(codigo: string): Promise<void> {
        const indice = this.pedidos.findIndex((p) => p.codigo === codigo);
        if (indice === -1) throw new ErroNaoEncontrado("Pedido não encontrado.");
        this.pedidos.splice(indice, 1);
    }
}
