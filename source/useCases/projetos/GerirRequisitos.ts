import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Projeto from "../../domain/entity/Projeto";
import RequisitoProjeto, { TIPOS_REQUISITO, TipoRequisito } from "../../domain/entity/RequisitoProjeto";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirNaoGeral } from "./sincronizarGeral";

export const MAX_REQUISITOS_POR_LOTE = 200;

/**
 * Requisitos do projeto (sessão 33b): criar em lote (texto colado com `;` dividido pelo front), editar o texto
 * e excluir o que não está ligado a tarefa. Quem pode é decidido na rota (líder e gestão).
 */
export default class GerirRequisitos {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async criar(projeto: Projeto, tipo: unknown, textos: unknown): Promise<RequisitoProjeto[]> {
        exigirNaoGeral(projeto);
        if (!TIPOS_REQUISITO.includes(tipo as TipoRequisito)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.TIPO_INVALIDO(String(tipo ?? "")), "REQUISITO_TIPO_INVALIDO");
        }
        if (!Array.isArray(textos) || !textos.every((t) => typeof t === "string")) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.LISTA_INVALIDA, "REQUISITOS_INVALIDOS");
        }
        const limpos = textos.map((t) => t.trim()).filter((t) => t);
        if (limpos.length === 0) throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.VAZIOS, "REQUISITOS_VAZIOS");
        if (limpos.length > MAX_REQUISITOS_POR_LOTE) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.REQUISITO.DEMAIS(MAX_REQUISITOS_POR_LOTE), "REQUISITOS_DEMAIS");
        }
        return this.factory.criarRequisitoRepository().criarVarios(projeto.codigo, tipo as TipoRequisito, limpos);
    }

    async editar(projeto: Projeto, codigo: string, texto: unknown): Promise<RequisitoProjeto> {
        await this.doProjeto(projeto, codigo);
        return this.factory.criarRequisitoRepository().editarTexto(codigo, typeof texto === "string" ? texto : "");
    }

    async excluir(projeto: Projeto, codigo: string): Promise<void> {
        await this.doProjeto(projeto, codigo);
        const repo = this.factory.criarRequisitoRepository();
        const { total, naLixeira } = await repo.contarTarefas(codigo);
        if (total > 0) throw new ErroConflito(MENSAGENS_DE_ERRO.REQUISITO.EM_USO(total, naLixeira), "REQUISITO_EM_USO");
        await repo.excluir(codigo);
    }

    private async doProjeto(projeto: Projeto, codigo: string): Promise<RequisitoProjeto> {
        const r = await this.factory.criarRequisitoRepository().buscarPorCodigo(codigo);
        if (!r || r.codigoProjeto !== projeto.codigo) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.REQUISITO.NAO_ENCONTRADO);
        return r;
    }
}
