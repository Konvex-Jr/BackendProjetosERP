import LoteCertificadoRepositoryInterface, {
    CertificadoCongelado,
    LoteCertificado,
    SituacaoLote,
} from "../../../domain/interfaces/LoteCertificadoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

const SELECT_LOTE = `SELECT codigo, projeto_codigo, projeto_nome, situacao, criado_em, presidente_codigo, presidente_nome,
    presidente_em, presidente_ip, orientador_nome, orientador_email, orientador_em, orientador_ip, token_hash, token_expira,
    codigo_hash, codigo_expira, codigo_pedido_em, codigo_erros, codigo_pedidos FROM lotes_certificado`;

const SELECT_CERT = `SELECT codigo, lote_codigo, usuario_codigo, pessoa_nome, projeto_nome, classe, inicio::text AS inicio,
    fim::text AS fim, horas, tarefas_concluidas, tarefas_sem_horas, destaques, validacao, hash FROM certificados`;

function lote(l: any): LoteCertificado {
    return {
        codigo: l.codigo,
        codigoProjeto: l.projeto_codigo,
        projetoNome: l.projeto_nome,
        situacao: l.situacao as SituacaoLote,
        criadoEm: l.criado_em,
        codigoPresidente: l.presidente_codigo,
        presidente: l.presidente_em ? { nome: l.presidente_nome, em: l.presidente_em, ip: l.presidente_ip } : null,
        orientadorNome: l.orientador_nome,
        orientadorEmail: l.orientador_email,
        orientadorEm: l.orientador_em,
        orientadorIp: l.orientador_ip,
        tokenHash: l.token_hash,
        tokenExpira: l.token_expira,
        codigoHash: l.codigo_hash,
        codigoExpira: l.codigo_expira,
        codigoPedidoEm: l.codigo_pedido_em,
        codigoErros: Number(l.codigo_erros),
        codigoPedidos: Number(l.codigo_pedidos),
    };
}

function certificado(c: any): CertificadoCongelado {
    return {
        codigo: c.codigo,
        codigoLote: c.lote_codigo,
        codigoUsuario: c.usuario_codigo,
        pessoa: c.pessoa_nome,
        projeto: c.projeto_nome,
        classe: c.classe,
        inicio: c.inicio,
        fim: c.fim,
        horas: Number(c.horas),
        tarefasConcluidas: Number(c.tarefas_concluidas),
        tarefasSemHoras: Number(c.tarefas_sem_horas),
        destaques: c.destaques ?? [],
        validacao: c.validacao,
        hash: c.hash,
    };
}

/** Lotes e certificados da sessão 36 no PostgreSQL. */
export default class LoteCertificadoRepositoryDatabase implements LoteCertificadoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async criar(codigoProjeto: string, projetoNome: string): Promise<LoteCertificado | null> {
        const linhas = await this.conexao.consultar(
            `INSERT INTO lotes_certificado (projeto_codigo, projeto_nome, situacao) VALUES ($1, $2, 'aguardando_presidente')
             ON CONFLICT (projeto_codigo) WHERE situacao <> 'cancelado' DO NOTHING
             RETURNING codigo`,
            [codigoProjeto, projetoNome],
        );
        return linhas.length ? this.buscar(linhas[0].codigo) : null;
    }

    async cancelarSeAguardaPresidente(codigo: string): Promise<boolean> {
        const linhas = await this.conexao.consultar(
            `UPDATE lotes_certificado SET situacao = 'cancelado' WHERE codigo = $1 AND situacao = 'aguardando_presidente' RETURNING codigo`,
            [codigo],
        );
        return linhas.length > 0;
    }

    async buscar(codigo: string) {
        const linhas = await this.conexao.consultar(`${SELECT_LOTE} WHERE codigo = $1`, [codigo]);
        return linhas.length ? lote(linhas[0]) : null;
    }

    async buscarAtivoDoProjeto(codigoProjeto: string) {
        const linhas = await this.conexao.consultar(`${SELECT_LOTE} WHERE projeto_codigo = $1 AND situacao <> 'cancelado'`, [
            codigoProjeto,
        ]);
        return linhas.length ? lote(linhas[0]) : null;
    }

    async listarPorSituacao(situacao: SituacaoLote) {
        const linhas = await this.conexao.consultar(`${SELECT_LOTE} WHERE situacao = $1 ORDER BY criado_em, codigo`, [situacao]);
        return linhas.map(lote);
    }

    async travar(codigo: string) {
        const linhas = await this.conexao.consultar(`${SELECT_LOTE} WHERE codigo = $1 FOR UPDATE`, [codigo]);
        return linhas.length ? lote(linhas[0]) : null;
    }

    async salvar(l: LoteCertificado) {
        await this.conexao.consultar(
            `UPDATE lotes_certificado SET situacao = $2, presidente_codigo = $3, presidente_nome = $4, presidente_em = $5,
                presidente_ip = $6, orientador_nome = $7, orientador_email = $8, orientador_em = $9, orientador_ip = $10,
                token_hash = $11, token_expira = $12, codigo_hash = $13, codigo_expira = $14, codigo_pedido_em = $15,
                codigo_erros = $16, codigo_pedidos = $17
             WHERE codigo = $1`,
            [
                l.codigo,
                l.situacao,
                l.codigoPresidente,
                l.presidente?.nome ?? null,
                l.presidente?.em ?? null,
                l.presidente?.ip ?? null,
                l.orientadorNome,
                l.orientadorEmail,
                l.orientadorEm,
                l.orientadorIp,
                l.tokenHash,
                l.tokenExpira,
                l.codigoHash,
                l.codigoExpira,
                l.codigoPedidoEm,
                l.codigoErros,
                l.codigoPedidos,
            ],
        );
    }

    async buscarPorTokenHash(tokenHash: string) {
        const linhas = await this.conexao.consultar(`${SELECT_LOTE} WHERE token_hash = $1`, [tokenHash]);
        return linhas.length ? lote(linhas[0]) : null;
    }

    async inserirCertificados(certificados: CertificadoCongelado[]) {
        for (const c of certificados) {
            await this.conexao.consultar(
                `INSERT INTO certificados (codigo, lote_codigo, usuario_codigo, pessoa_nome, projeto_nome, classe, inicio, fim,
                    horas, tarefas_concluidas, tarefas_sem_horas, destaques, validacao, hash)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)`,
                [
                    c.codigo,
                    c.codigoLote,
                    c.codigoUsuario,
                    c.pessoa,
                    c.projeto,
                    c.classe,
                    c.inicio,
                    c.fim,
                    c.horas,
                    c.tarefasConcluidas,
                    c.tarefasSemHoras,
                    JSON.stringify(c.destaques),
                    c.validacao,
                    c.hash,
                ],
            );
        }
    }

    async listarCertificadosDoLote(codigoLote: string) {
        const linhas = await this.conexao.consultar(`${SELECT_CERT} WHERE lote_codigo = $1 ORDER BY pessoa_nome, codigo`, [codigoLote]);
        return linhas.map(certificado);
    }

    async listarCertificadosDoUsuario(codigoUsuario: string) {
        const linhas = await this.conexao.consultar(`${SELECT_CERT} WHERE usuario_codigo = $1 ORDER BY fim DESC, codigo`, [codigoUsuario]);
        return linhas.map(certificado);
    }

    async buscarCertificado(codigo: string) {
        const linhas = await this.conexao.consultar(`${SELECT_CERT} WHERE codigo = $1`, [codigo]);
        return linhas.length ? certificado(linhas[0]) : null;
    }

    async buscarPorValidacao(validacao: string) {
        const linhas = await this.conexao.consultar(`${SELECT_CERT} WHERE validacao = $1`, [validacao]);
        return linhas.length ? certificado(linhas[0]) : null;
    }
}
