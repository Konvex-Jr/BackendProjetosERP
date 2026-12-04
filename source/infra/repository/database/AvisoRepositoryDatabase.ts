import AvisoRepositoryInterface, { NovoAviso, RegistroAviso, TipoAviso } from "../../../domain/interfaces/AvisoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Avisos no PostgreSQL. */
export default class AvisoRepositoryDatabase implements AvisoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async criarVarios(avisos: NovoAviso[]): Promise<NovoAviso[]> {
        const gravados: NovoAviso[] = [];
        for (const a of avisos) {
            const linhas = await this.conexao.consultar(
                `INSERT INTO avisos (usuario_codigo, tipo, tarefa_codigo, capacitacao_codigo, autor_codigo, pedido_codigo, lote_codigo)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (usuario_codigo, tarefa_codigo) WHERE tipo = 'tarefa_recebida' AND lido_em IS NULL DO NOTHING
                 RETURNING codigo`,
                [a.codigoUsuario, a.tipo, a.codigoTarefa, a.codigoCapacitacao, a.codigoAutor, a.codigoPedido ?? null, a.codigoLote ?? null],
            );
            if (linhas.length) gravados.push(a);
        }
        return gravados;
    }

    async listarDoUsuario(codigoUsuario: string): Promise<RegistroAviso[]> {
        const linhas = await this.conexao.consultar(
            `SELECT codigo, usuario_codigo, tipo, tarefa_codigo, capacitacao_codigo, autor_codigo, pedido_codigo, lote_codigo, criado_em, lido_em
             FROM avisos WHERE usuario_codigo = $1 ORDER BY criado_em DESC, codigo`,
            [codigoUsuario],
        );
        return linhas.map((l: any) => ({
            codigo: l.codigo,
            codigoUsuario: l.usuario_codigo,
            tipo: l.tipo as TipoAviso,
            codigoTarefa: l.tarefa_codigo,
            codigoCapacitacao: l.capacitacao_codigo,
            codigoAutor: l.autor_codigo,
            codigoPedido: l.pedido_codigo ?? null,
            codigoLote: l.lote_codigo ?? null,
            criadoEm: l.criado_em,
            lidoEm: l.lido_em,
        }));
    }

    async marcarLidos(codigoUsuario: string, codigos?: string[]): Promise<void> {
        if (!codigos) {
            await this.conexao.consultar("UPDATE avisos SET lido_em = now() WHERE usuario_codigo = $1 AND lido_em IS NULL", [
                codigoUsuario,
            ]);
            return;
        }
        const validos = codigos.filter((c) => UUID.test(c));
        if (!validos.length) return;
        await this.conexao.consultar(
            "UPDATE avisos SET lido_em = now() WHERE usuario_codigo = $1 AND lido_em IS NULL AND codigo = ANY($2::uuid[])",
            [codigoUsuario, validos],
        );
    }

    async apagarLidosAntes(codigoUsuario: string, limite: Date): Promise<void> {
        // O pedido de período para aprovar (34a) sustenta um item de "Precisa de você": só sai quando o pedido é
        // decidido ou cancelado, nunca por tempo ("marcar tudo como lido" também o marca).
        await this.conexao.consultar(
            "DELETE FROM avisos WHERE usuario_codigo = $1 AND lido_em IS NOT NULL AND lido_em < $2 AND tipo <> 'periodo_para_aprovar'",
            [codigoUsuario, limite],
        );
    }

    async excluirDoPedido(codigoPedido: string, tipo?: TipoAviso): Promise<void> {
        await this.conexao.consultar("DELETE FROM avisos WHERE pedido_codigo = $1 AND ($2::text IS NULL OR tipo = $2)", [
            codigoPedido,
            tipo ?? null,
        ]);
    }
}
