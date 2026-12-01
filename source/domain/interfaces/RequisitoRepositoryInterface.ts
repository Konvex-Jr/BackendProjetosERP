import RequisitoProjeto, { TipoRequisito } from "../entity/RequisitoProjeto";

/** Requisitos de um projeto (sessão 33b). */
export default interface RequisitoRepositoryInterface {
    /** Requisitos do projeto na ordem RF, RNF, RN, AC e, dentro do tipo, por número. */
    listarDoProjeto(codigoProjeto: string): Promise<RequisitoProjeto[]>;
    buscarPorCodigo(codigo: string): Promise<RequisitoProjeto | null>;
    /** Com o projeto travado, numera a partir do maior número do tipo no projeto e grava todos. */
    criarVarios(codigoProjeto: string, tipo: TipoRequisito, textos: string[]): Promise<RequisitoProjeto[]>;
    editarTexto(codigo: string, texto: string): Promise<RequisitoProjeto>;
    /** Quantas tarefas ligam o requisito, inclusive as da lixeira. */
    contarTarefas(codigo: string): Promise<number>;
    excluir(codigo: string): Promise<void>;
}
