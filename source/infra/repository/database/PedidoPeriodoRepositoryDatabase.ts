import PedidoPeriodo from "../../../domain/entity/PedidoPeriodo";
import PedidoPeriodoRepositoryInterface, { DecisaoPedido } from "../../../domain/interfaces/PedidoPeriodoRepositoryInterface";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import ConexaoBanco from "../../database/ConexaoBanco";
import { dataParaSql } from "../../database/conversoes";

const SELECT = `
    SELECT p.codigo, p.usuario_codigo, p.inicio, p.fim, p.situacao, p.motivo_recusa, p.criado_em,
           p.decidido_por, p.decidido_em, p.periodo_codigo,
           a.codigo AS area_codigo, a.nome AS area_nome,
           c.codigo AS cargo_codigo, c.nome AS cargo_nome, c.posicao AS cargo_posicao
    FROM pedidos_periodo p
    JOIN areas a ON a.codigo = p.area_codigo
    LEFT JOIN cargos c ON c.codigo = p.cargo_codigo
`;

function paraEntidade(l: any): PedidoPeriodo {
    return new PedidoPeriodo({
        codigo: l.codigo,
        codigoUsuario: l.usuario_codigo,
        area: { codigo: l.area_codigo, nome: l.area_nome },
        cargo: l.cargo_codigo ? { codigo: l.cargo_codigo, nome: l.cargo_nome, posicao: l.cargo_posicao } : null,
        inicio: l.inicio,
        fim: l.fim,
        situacao: l.situacao,
        motivoRecusa: l.motivo_recusa ?? null,
        criadoEm: l.criado_em,
        decididoPor: l.decidido_por ?? null,
        decididoEm: l.decidido_em ?? null,
        codigoPeriodo: l.periodo_codigo ?? null,
    });
}

/** Pedidos de período no PostgreSQL (tabela `pedidos_periodo`, migração 037). */
export default class PedidoPeriodoRepositoryDatabase implements PedidoPeriodoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async criar(pedido: PedidoPeriodo): Promise<PedidoPeriodo> {
        await this.conexao.consultar(
            `INSERT INTO pedidos_periodo (codigo, usuario_codigo, area_codigo, cargo_codigo, inicio, fim, situacao, criado_em)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
                pedido.codigo,
                pedido.codigoUsuario,
                pedido.area.codigo,
                pedido.cargo?.codigo ?? null,
                dataParaSql(pedido.inicio),
                dataParaSql(pedido.fim),
                pedido.situacao,
                pedido.criadoEm,
            ],
        );
        return pedido;
    }

    async buscarPorCodigo(codigo: string): Promise<PedidoPeriodo | null> {
        const linhas = await this.conexao.consultar(`${SELECT} WHERE p.codigo = $1`, [codigo]);
        return linhas.length ? paraEntidade(linhas[0]) : null;
    }

    async listarDe(codigoUsuario: string): Promise<PedidoPeriodo[]> {
        const linhas = await this.conexao.consultar(`${SELECT} WHERE p.usuario_codigo = $1 ORDER BY p.criado_em DESC, p.codigo`, [
            codigoUsuario,
        ]);
        return linhas.map(paraEntidade);
    }

    async travar(codigo: string): Promise<PedidoPeriodo | null> {
        // FOR UPDATE não aceita o lado nulo do LEFT JOIN: trava só a linha do pedido (OF p).
        const linhas = await this.conexao.consultar(`${SELECT} WHERE p.codigo = $1 FOR UPDATE OF p`, [codigo]);
        return linhas.length ? paraEntidade(linhas[0]) : null;
    }

    async decidir(codigo: string, decisao: DecisaoPedido): Promise<void> {
        const linhas = await this.conexao.consultar(
            `UPDATE pedidos_periodo
             SET situacao = $2, motivo_recusa = $3, decidido_por = $4, decidido_em = $5, periodo_codigo = $6
             WHERE codigo = $1 RETURNING codigo`,
            [codigo, decisao.situacao, decisao.motivoRecusa, decisao.decididoPor, decisao.decididoEm, decisao.codigoPeriodo],
        );
        if (linhas.length === 0) throw new ErroNaoEncontrado("Pedido não encontrado.");
    }

    async excluir(codigo: string): Promise<void> {
        const linhas = await this.conexao.consultar("DELETE FROM pedidos_periodo WHERE codigo = $1 RETURNING codigo", [codigo]);
        if (linhas.length === 0) throw new ErroNaoEncontrado("Pedido não encontrado.");
    }
}
