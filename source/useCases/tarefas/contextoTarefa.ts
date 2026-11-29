import { arvoreObrigatoria } from "../../domain/entity/Area";
import PeriodoArea from "../../domain/entity/PeriodoArea";
import Projeto from "../../domain/entity/Projeto";
import Tarefa from "../../domain/entity/Tarefa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { areasDaInovacao, ContextoTarefa } from "../../shared/seguranca/regrasTarefa";

/**
 * Sessão 32a: o que `regrasTarefa` precisa além da tarefa e do projeto, para várias tarefas numa leitura só.
 * Posição de quem criou: presidente (cargo de posição 1 aberto em qualquer área) = 1; senão o cargo do período
 * aberto na árvore de Projetos; senão o período com cargo mais recente na árvore; senão o mais recente em
 * qualquer área (quem saiu conta pelo último cargo, regra da 31a); sem cargo = 4.
 */
export async function contextosDasTarefas(
    factory: RepositoryFactoryInterface,
    tarefas: readonly Tarefa[],
): Promise<(tarefa: Tarefa, projeto: Projeto | null) => ContextoTarefa> {
    const areas = await factory.criarAreaRepository().listar();
    const inovacao = areasDaInovacao(areas);
    const arvore = arvoreObrigatoria(areas);
    const criadores = new Set(tarefas.map((t) => t.criadaPor?.codigo).filter((c): c is string => !!c));
    const posicoes = new Map<string, number>();
    if (criadores.size) {
        const cargos = new Map((await factory.criarCargoRepository().listar()).map((c) => [c.codigo, c]));
        const periodos = (await factory.criarPeriodoAreaRepository().listarDasAreas(areas.map((a) => a.codigo))).filter(
            (p) => criadores.has(p.codigoUsuario) && p.cargo && cargos.has(p.cargo.codigo),
        );
        const posicao = (p: PeriodoArea) => cargos.get(p.cargo!.codigo)!.posicao;
        const recente = (a: PeriodoArea, b: PeriodoArea) =>
            (b.aberto ? 1 : 0) - (a.aberto ? 1 : 0) ||
            (b.fim?.getTime() ?? 0) - (a.fim?.getTime() ?? 0) ||
            b.inicio.getTime() - a.inicio.getTime();
        for (const codigo of criadores) {
            const dele = periodos.filter((p) => p.codigoUsuario === codigo).sort(recente);
            const presidente = dele.some((p) => p.aberto && posicao(p) === 1);
            const naArvore = dele.find((p) => arvore.has(p.area.codigo));
            const escolhido = naArvore ?? dele[0];
            posicoes.set(codigo, presidente ? 1 : escolhido ? posicao(escolhido) : 4);
        }
    }
    return (tarefa, projeto) => ({
        posicaoCriador: tarefa.criadaPor ? (posicoes.get(tarefa.criadaPor.codigo) ?? 4) : null,
        daInovacao: !!projeto?.area && inovacao.has(projeto.area.codigo),
    });
}
