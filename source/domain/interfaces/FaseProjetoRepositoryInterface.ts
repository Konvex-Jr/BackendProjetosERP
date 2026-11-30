import FaseProjeto from "../entity/FaseProjeto";

/** Fases do cronograma de um projeto (sessão 33a). */
export default interface FaseProjetoRepositoryInterface {
    /** Fases do projeto na ordem. */
    listarDoProjeto(codigoProjeto: string): Promise<FaseProjeto[]>;
    /**
     * Troca as fases do projeto pela lista (a ordem é a posição na lista), numa transação com o projeto travado:
     * as tarefas das fases que saíram ficam sem fase, as que saíram são apagadas, as outras são criadas ou atualizadas.
     * Código de fase de outro projeto = ErroConflito `CRONOGRAMA_MUDOU`.
     */
    substituir(codigoProjeto: string, fases: FaseProjeto[]): Promise<void>;
}
