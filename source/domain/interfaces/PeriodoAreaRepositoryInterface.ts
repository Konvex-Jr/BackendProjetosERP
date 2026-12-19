import PeriodoArea from "../entity/PeriodoArea";

/**
 * Períodos da pessoa nas áreas (spec 23, seção 5). Substitui o histórico de cargo e área.
 * Dois períodos abertos da mesma pessoa lançam ErroConflito `PERIODO_ABERTO_DUPLICADO` (índice da 042).
 * Gravar um período que se sobrepõe a outro da mesma pessoa na mesma área lança
 * ErroValidacao `PERIODO_SOBREPOSTO` (no banco, pela constraint, mesmo em gravações simultâneas).
 */
export default interface PeriodoAreaRepositoryInterface {
    /** Todos os períodos da pessoa: abertos primeiro, depois por início decrescente. */
    listarDe(codigoUsuario: string): Promise<PeriodoArea[]>;
    /** Períodos abertos (fim nulo) de várias pessoas, numa consulta só. */
    listarAbertosDe(codigosUsuario: string[]): Promise<PeriodoArea[]>;
    /** Todos os períodos (abertos e encerrados) dessas áreas, numa consulta só. Monta a equipe do projeto geral. */
    listarDasAreas(codigosArea: string[]): Promise<PeriodoArea[]>;
    /** Períodos abertos com cargo que lidera, de todas as áreas. Monta a liderança do projeto geral. */
    listarAbertosQueLideram(): Promise<PeriodoArea[]>;
    /**
     * Sessão 37: um período virtual (não gravado; codigo = "virtual:" + código da pessoa) de Assessor na área obrigatória
     * para cada pessoa na EJ cujo período aberto está fora da árvore dessa área e cujo cargo (trainee: conjunto
     * "trainee"; sem cargo: "sem_cargo") tem `projetos.participar`. Início = o do período aberto real. Sem área
     * obrigatória ativa ou sem cargo Assessor: vazio.
     */
    listarParticipantesDeProjetos(): Promise<PeriodoArea[]>;
    buscarPorCodigo(codigo: string): Promise<PeriodoArea | null>;
    criar(periodo: PeriodoArea): Promise<PeriodoArea>;
    editar(periodo: PeriodoArea): Promise<PeriodoArea>;
    excluir(codigo: string): Promise<void>;
    /**
     * Encerra os períodos abertos da pessoa em `fim` e devolve quantos encerrou. O fim nunca fica
     * antes de início + 1 dia (o período [início, fim) não pode ficar vazio).
     */
    encerrarAbertosDe(codigoUsuario: string, fim: Date): Promise<number>;
}
