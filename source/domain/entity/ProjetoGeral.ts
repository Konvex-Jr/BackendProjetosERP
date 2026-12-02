import Area, { arvoreObrigatoria } from "./Area";
import Participacao from "./Participacao";
import PeriodoArea from "./PeriodoArea";
import Projeto from "./Projeto";
import Usuario from "./Usuario";
import StatusProjeto from "../enum/StatusProjeto";
import TipoProjeto from "../enum/TipoProjeto";

/** Prazo do projeto geral: não acaba (sessão 23b). */
const FIM_DO_GERAL = new Date("2099-12-31T00:00:00.000Z");

export function nomeDoGeral(area: Area): string {
    return `${area.nome} geral`;
}

/** Projeto geral da área: interno, fixo, sem equipe própria (a equipe vem dos períodos da área). */
export function novoGeral(area: Area, hoje: Date): Projeto {
    return new Projeto(
        nomeDoGeral(area),
        `Tarefas da área ${area.nome} que ainda não são projeto.`,
        hoje,
        FIM_DO_GERAL,
        area.ativa ? StatusProjeto.EM_EXECUCAO : StatusProjeto.ARQUIVADO,
        [],
        undefined,
        { area, tipo: TipoProjeto.INTERNO, geralDaArea: true },
    );
}

/**
 * Áreas cujos períodos formam a equipe do geral: a própria área; no geral da área obrigatória (Projetos), ela e
 * todas as subáreas, porque toda pessoa na EJ está nessa árvore (32a) e deve poder receber tarefas do geral.
 */
export function areasDaEquipeDoGeral(codigoArea: string, areas: readonly Area[]): Set<string> {
    const area = areas.find((a) => a.codigo === codigoArea);
    return area?.obrigatoria ? arvoreObrigatoria(areas) : new Set([codigoArea]);
}

/**
 * Equipe do projeto geral = quem está na área hoje (período aberto; no geral da obrigatória, em qualquer subárea).
 * Desde 25/11 quem saiu da área não aparece como ex-membro: no geral, só a equipe atual (com liderança da área e
 * permissões de abrir, ver `acessoAoProjeto`) abre completo. Uma linha por pessoa; o período na própria área vem antes do da subárea.
 */
export function comEquipeDaArea(
    projeto: Projeto,
    periodosDaArea: PeriodoArea[],
    usuarios: Map<string, Usuario>,
    lideres: string[],
    areasDaEquipe: Set<string> = new Set(projeto.area ? [projeto.area.codigo] : []),
): Projeto {
    const propria = projeto.area?.codigo;
    const abertos = periodosDaArea
        .filter((p) => p.aberto && areasDaEquipe.has(p.area.codigo))
        .sort((a, b) => Number(b.area.codigo === propria) - Number(a.area.codigo === propria));
    const participacoes: Participacao[] = [];
    const vistos = new Set<string>();
    for (const p of abertos) {
        if (vistos.has(p.codigoUsuario)) continue;
        const usuario = usuarios.get(p.codigoUsuario);
        if (!usuario) continue;
        vistos.add(p.codigoUsuario);
        participacoes.push(new Participacao(usuario, { funcao: p.cargo?.nome ?? null, dataEntrada: p.inicio, dataSaida: p.fim }));
    }
    return projeto.copiar({ participacoes, lideresDaArea: lideres });
}
