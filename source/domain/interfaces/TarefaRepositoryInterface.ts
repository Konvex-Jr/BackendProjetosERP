import Tarefa from "../entity/Tarefa";
import StatusTarefa from "../enum/StatusTarefa";

export interface ContagemTarefas {
    total: number;
    concluidas: number;
    /** Não concluídas com prazo anterior a hoje. */
    atrasadas: number;
    /** Não concluídas com prazo de hoje até o domingo da semana. */
    semana: number;
}

/** Tarefa na lixeira (sessão 32b): fica 7 dias, depois é apagada de vez. */
export interface TarefaNaLixeira {
    tarefa: Tarefa;
    excluidaEm: Date;
    codigoExcluidaPor: string | null;
}

/** Tarefas (sempre de um projeto). Tarefa na lixeira não aparece em nenhuma leitura, só nas da lixeira. Não aplica permissão: quem decide o que a pessoa vê é regrasTarefa. */
export default interface TarefaRepositoryInterface {
    criar(tarefa: Tarefa): Promise<Tarefa>;
    /** `semConcluidas`: deixa as concluídas de fora (ocupação, 33d: não lê anos de histórico à toa). */
    listar(opcoes?: { semConcluidas?: boolean }): Promise<Tarefa[]>;
    /** `comLixeira`: inclui as da lixeira (só para mudar colunas do quadro, que valem para elas também). */
    listarPorProjeto(codigoProjeto: string, opcoes?: { comLixeira?: boolean }): Promise<Tarefa[]>;
    /**
     * Só os códigos das tarefas do projeto, sem montar entidades (não revalida as tarefas). Inclui as da lixeira,
     * salvo com `ativas` (contar o que a tela mostra).
     */
    listarCodigosPorProjeto(codigoProjeto: string, opcoes?: { ativas?: boolean }): Promise<string[]>;
    /** Contagens por projeto (sem permissão: o progresso é igual para quem vê o projeto). `hoje` é o dia de São Paulo. */
    contarPorProjetos(codigosProjetos: string[], hoje: Date): Promise<Map<string, ContagemTarefas>>;
    /** Tarefas abertas (nem concluída nem em análise) fora da lixeira com prazo em um dos dias (meia-noite UTC). */
    listarComPrazoEm(dias: Date[]): Promise<Tarefa[]>;
    listarPorResponsavel(codigoUsuario: string, opcoes?: { semConcluidas?: boolean }): Promise<Tarefa[]>;
    buscarPorCodigo(codigo: string): Promise<Tarefa | null>;
    editar(tarefa: Tarefa): Promise<Tarefa>;
    /** Marca ou desmarca um item do checklist sem regravar a tarefa. Falso se o item não é dessa tarefa. */
    marcarItem(codigoTarefa: string, codigoItem: string, feito: boolean): Promise<boolean>;
    /** Apaga de vez (rotina da lixeira e exclusão do projeto). */
    excluir(codigo: string): Promise<void>;
    moverParaLixeira(codigo: string, codigoUsuario: string, em: Date): Promise<void>;
    /** Tira da lixeira e põe no fim da coluna em que ela está. */
    restaurar(codigo: string): Promise<void>;
    /** Lixeira do projeto, da excluída mais recente para a mais antiga. */
    listarLixeira(codigoProjeto: string): Promise<TarefaNaLixeira[]>;
    buscarNaLixeira(codigo: string): Promise<TarefaNaLixeira | null>;
    listarCodigosNaLixeiraAntesDe(limite: Date): Promise<string[]>;
    /**
     * Trava a tarefa até o fim da transação se ela ainda está na lixeira desde antes de `limite` (FOR UPDATE).
     * Falso se foi restaurada nesse meio-tempo: a rotina não apaga tarefa viva.
     */
    travarNaLixeiraAntesDe(codigo: string, limite: Date): Promise<boolean>;
    /**
     * Sessão 32c: trava a tarefa viva até o fim da transação (FOR UPDATE) e devolve o status atual; null se não existe
     * ou está na lixeira. Para conferir o `statusEsperado` (aprovar pelo sininho) sem corrida com outra mudança.
     */
    travarStatus(codigo: string): Promise<StatusTarefa | null>;
    /**
     * Sessão 32a: põe a tarefa antes de `antesDe` (ou no fim, se nulo) dentro da coluna em que ela está e renumera
     * a coluna. `antesDe` que não está nessa coluna: 409 QUADRO_MUDOU. Tarefa nova e tarefa que muda de coluna
     * entram no fim sozinhas (criar/editar). As listas saem na ordem da posição.
     */
    posicionar(codigo: string, antesDe: string | null): Promise<void>;
    /**
     * Trava a coluna de destino para renumerar (projeto FOR KEY SHARE → coluna FOR NO KEY UPDATE) antes de mudar a
     * tarefa de coluna e posicionar na mesma transação. Sem isso, dois cartões levados à mesma coluna ao mesmo tempo
     * seguravam o FOR SHARE da gravação e esperavam um pelo outro no `posicionar` (40P01). Na memória não faz nada.
     */
    reservarColuna(codigoProjeto: string, codigoColuna: string): Promise<void>;
    excluirPorProjeto(codigoProjeto: string): Promise<void>;
}
