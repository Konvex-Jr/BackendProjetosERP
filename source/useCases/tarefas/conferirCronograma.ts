import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Projeto from "../../domain/entity/Projeto";
import Tarefa from "../../domain/entity/Tarefa";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

/**
 * Predecessoras novas (sessão 33a): existem, são do mesmo projeto e não fecham ciclo. Só as `incluidas`
 * (as que não estavam na tarefa) são conferidas: dado antigo não trava a edição do resto (lição da 24b).
 * `codigoTarefa` nulo = tarefa nova (ninguém depende dela ainda, então não há ciclo possível).
 */
export async function conferirDependencias(
    factory: RepositoryFactoryInterface,
    projeto: Projeto,
    codigoTarefa: string | null,
    incluidas: string[],
): Promise<void> {
    if (incluidas.length === 0) return;
    if (codigoTarefa && incluidas.includes(codigoTarefa)) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIA_PROPRIA, "DEPENDENCIA_PROPRIA");
    }
    const tarefas = factory.criarTarefaRepository();
    const doProjeto = new Map((await tarefas.listarPorProjeto(projeto.codigo)).map((t) => [t.codigo, t]));
    for (const codigo of incluidas) {
        if (doProjeto.has(codigo)) continue;
        const achada = await tarefas.buscarPorCodigo(codigo);
        if (!achada) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIA_NAO_ENCONTRADA(codigo));
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIA_OUTRO_PROJETO, "DEPENDENCIA_OUTRO_PROJETO");
    }
    if (!codigoTarefa) return;
    // Ciclo: alguma predecessora nova já depende (direta ou indiretamente) desta tarefa.
    for (const codigo of incluidas) {
        const vistos = new Set<string>();
        const pilha = [codigo];
        while (pilha.length) {
            const atual = pilha.pop()!;
            if (atual === codigoTarefa) {
                throw new ErroValidacao(
                    MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIA_CIRCULAR(doProjeto.get(codigo)!.titulo),
                    "DEPENDENCIA_CIRCULAR",
                );
            }
            if (vistos.has(atual)) continue;
            vistos.add(atual);
            pilha.push(...(doProjeto.get(atual)?.dependeDe ?? []));
        }
    }
}

/** Fase escolhida (sessão 33a): existe no projeto; o projeto geral não tem fases. Nula sempre passa. */
export async function conferirFase(factory: RepositoryFactoryInterface, projeto: Projeto, codigoFase: string | null): Promise<void> {
    if (codigoFase === null) return;
    if (projeto.geralDaArea) throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.GERAL_SEM_FASES, "PROJETO_GERAL_FIXO");
    const fases = await factory.criarFaseProjetoRepository().listarDoProjeto(projeto.codigo);
    if (!fases.some((f) => f.codigo === codigoFase)) throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.FASE_INVALIDA, "FASE_INVALIDA");
}

/**
 * Requisitos novos na tarefa (sessão 33b): existem e são do projeto. Só os `incluidos` são conferidos. O geral não
 * tem requisitos.
 */
export async function conferirRequisitos(factory: RepositoryFactoryInterface, projeto: Projeto, incluidos: string[]): Promise<void> {
    if (incluidos.length === 0) return;
    if (projeto.geralDaArea) throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.GERAL_SEM_REQUISITOS, "PROJETO_GERAL_FIXO");
    const doProjeto = new Set((await factory.criarRequisitoRepository().listarDoProjeto(projeto.codigo)).map((r) => r.codigo));
    if (incluidos.some((c) => !doProjeto.has(c))) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.REQUISITO_INVALIDO, "REQUISITO_INVALIDO");
    }
}

/** Algum campo do cronograma veio preenchido (criar)? Vazio, nulo e lista vazia não contam. */
export function temCamposDeCronograma(dados: {
    codigoFase?: string | null;
    prontoQuando?: string | null;
    horasEstimadas?: number | null;
    dependeDe?: string[];
    requisitos?: string[];
}): boolean {
    return (
        !!dados.codigoFase ||
        (typeof dados.prontoQuando === "string" && dados.prontoQuando.trim() !== "") ||
        (dados.horasEstimadas !== undefined && dados.horasEstimadas !== null) ||
        (dados.dependeDe?.length ?? 0) > 0 ||
        (dados.requisitos?.length ?? 0) > 0
    );
}

const mesmoConjunto = (a: string[], b: string[]) => a.length === b.length && a.every((c) => b.includes(c));

/** Algum campo do cronograma mudou na edição (sessão 33b)? Reenviar o mesmo valor não conta. */
/** Campos do cronograma na tarefa (ou na edição pedida, antes de montar a tarefa). */
export type CamposCronograma = Pick<Tarefa, "codigoFase" | "prontoQuando" | "horasEstimadas" | "dependeDe" | "requisitos">;

export function mudouCronograma(atual: CamposCronograma, editada: CamposCronograma): boolean {
    return (
        atual.codigoFase !== editada.codigoFase ||
        atual.prontoQuando !== editada.prontoQuando ||
        atual.horasEstimadas !== editada.horasEstimadas ||
        !mesmoConjunto(atual.dependeDe, editada.dependeDe) ||
        !mesmoConjunto(atual.requisitos, editada.requisitos)
    );
}
