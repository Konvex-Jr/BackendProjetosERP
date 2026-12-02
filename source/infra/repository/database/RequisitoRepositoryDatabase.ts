import RequisitoProjeto, { TipoRequisito } from "../../../domain/entity/RequisitoProjeto";
import RequisitoRepositoryInterface, { TarefasDoRequisito } from "../../../domain/interfaces/RequisitoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

const COLUNAS = "codigo, projeto_codigo, tipo, numero, texto";
const ORDEM = "array_position(ARRAY['RF','RNF','RN','AC'], tipo), numero";
const montar = (l: any) => new RequisitoProjeto(l.projeto_codigo, l.tipo, l.numero, l.texto, l.codigo);

export default class RequisitoRepositoryDatabase implements RequisitoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async listarDoProjeto(codigoProjeto: string): Promise<RequisitoProjeto[]> {
        const linhas = await this.conexao.consultar(
            `SELECT ${COLUNAS} FROM requisitos_projeto WHERE projeto_codigo = $1 ORDER BY ${ORDEM}`,
            [codigoProjeto],
        );
        return linhas.map(montar);
    }

    async buscarPorCodigo(codigo: string): Promise<RequisitoProjeto | null> {
        const linhas = await this.conexao.consultar(`SELECT ${COLUNAS} FROM requisitos_projeto WHERE codigo::text = $1`, [codigo]);
        return linhas.length ? montar(linhas[0]) : null;
    }

    async criarVarios(codigoProjeto: string, tipo: TipoRequisito, textos: string[]): Promise<RequisitoProjeto[]> {
        return this.conexao.transacao(async (conexao) => {
            // Mesma trava das fases: dois lotes ao mesmo tempo no projeto esperam um pelo outro e não repetem número.
            const projeto = await conexao.consultar("SELECT codigo FROM projetos WHERE codigo = $1 FOR NO KEY UPDATE", [codigoProjeto]);
            if (projeto.length === 0) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
            const [{ maior }] = await conexao.consultar(
                "SELECT COALESCE(MAX(numero), 0)::int AS maior FROM requisitos_projeto WHERE projeto_codigo = $1 AND tipo = $2",
                [codigoProjeto, tipo],
            );
            const novos = textos.map((texto, i) => new RequisitoProjeto(codigoProjeto, tipo, maior + i + 1, texto));
            for (const r of novos) {
                await conexao.consultar(
                    "INSERT INTO requisitos_projeto (codigo, projeto_codigo, tipo, numero, texto) VALUES ($1, $2, $3, $4, $5)",
                    [r.codigo, codigoProjeto, r.tipo, r.numero, r.texto],
                );
            }
            return novos;
        });
    }

    async editarTexto(codigo: string, texto: string): Promise<RequisitoProjeto> {
        const atual = await this.buscarPorCodigo(codigo);
        if (!atual) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.REQUISITO.NAO_ENCONTRADO);
        const editado = atual.comTexto(texto);
        await this.conexao.consultar("UPDATE requisitos_projeto SET texto = $2 WHERE codigo = $1", [codigo, editado.texto]);
        return editado;
    }

    async contarTarefas(codigo: string): Promise<TarefasDoRequisito> {
        const [{ total, na_lixeira }] = await this.conexao.consultar(
            `SELECT count(*)::int AS total, count(*) FILTER (WHERE t.excluida_em IS NOT NULL)::int AS na_lixeira
               FROM tarefa_requisitos tr JOIN tarefas t ON t.codigo = tr.tarefa_codigo
              WHERE tr.requisito_codigo::text = $1`,
            [codigo],
        );
        return { total, naLixeira: na_lixeira };
    }

    async excluir(codigo: string): Promise<void> {
        await this.conexao.consultar("DELETE FROM requisitos_projeto WHERE codigo::text = $1", [codigo]);
    }
}
