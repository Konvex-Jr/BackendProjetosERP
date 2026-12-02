import RequisitoProjeto, { TipoRequisito } from "../entity/RequisitoProjeto";

export type TarefasDoRequisito = { total: number; naLixeira: number };

/** Requisitos de um projeto (sessão 33b). */
export default interface RequisitoRepositoryInterface {
    /** Requisitos do projeto na ordem RF, RNF, RN, AC e, dentro do tipo, por número. */
    listarDoProjeto(codigoProjeto: string): Promise<RequisitoProjeto[]>;
    buscarPorCodigo(codigo: string): Promise<RequisitoProjeto | null>;
    /** Com o projeto travado, numera a partir do maior número do tipo no projeto e grava todos. */
    criarVarios(codigoProjeto: string, tipo: TipoRequisito, textos: string[]): Promise<RequisitoProjeto[]>;
    editarTexto(codigo: string, texto: string): Promise<RequisitoProjeto>;
    /** Quantas tarefas ligam o requisito (total, inclusive as da lixeira) e quantas delas estão na lixeira. */
    contarTarefas(codigo: string): Promise<TarefasDoRequisito>;
    excluir(codigo: string): Promise<void>;
}
