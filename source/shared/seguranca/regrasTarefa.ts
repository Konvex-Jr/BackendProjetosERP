import Projeto from "../../domain/entity/Projeto";
import Tarefa from "../../domain/entity/Tarefa";
import Area from "../../domain/entity/Area";
import { cargoNosProjetos, Permissao, temPermissao, UsuarioAutenticado } from "./permissoes";
import { acessoAoProjeto } from "./visibilidadeProjetos";

/**
 * Política única de tarefas (sessões 8b, 20 e 23b). Tudo o que decide quem pode o quê numa tarefa fica aqui.
 *
 * Tarefa de projeto (8b), pelo papel no projeto:
 * - gestao (tarefas.gerirTodas) e lider: tudo;
 * - participante (equipe atual): cria (fica como responsável), conclui/reabre as suas, comenta; se criou a tarefa,
 *   também a edita e exclui (`editar`, sessão 24b), sem trocar responsáveis nem situação (isso é de `organizar` e `mudarStatus`);
 * - nenhum: só vê se for responsável ou tiver participado do projeto.
 *
 * Sessão 31a: todo projeto é fechado. Quem não abre o projeto (`acessoAoProjeto`) não vê nem faz nada nas
 * tarefas dele, nem sendo responsável nem com `tarefas.gerirTodas`. Quem abre segue as regras acima.
 *
 * Projeto geral da área (sessão 23b): a equipe vem dos períodos na área (aberto = equipe atual, encerrado = ex-equipe)
 * e quem tem cargo que lidera a área (`lideresDaArea`) conta como líder: organiza tudo, mas não entra como
 * responsável, porque não está na equipe. Toda tarefa tem projeto: a tarefa avulsa (8c) acabou.
 */
export type PapelProjeto = "gestao" | "lider" | "participante" | "nenhum";

export interface RegrasTarefa {
    ver: boolean;
    /**
     * Sessão 33b: mudar fase, pronto quando, horas, dependências e requisitos. Líder e gestão; no projeto geral da área
     * (sem cronograma) vale o mesmo que `editar`.
     */
    cronograma: boolean;
    /** Troca responsáveis. Desde a 32a é o mesmo que `editar` (todos da equipe criam com responsáveis). */
    organizar: boolean;
    /** Edita e exclui (32a): quem criou (na equipe atual ou gestão) ou quem está acima de quem criou e abre o projeto. */
    editar: boolean;
    mudarStatus: boolean;
    comentar: boolean;
    /** Sessão 32a: mudar a posição do cartão dentro da mesma coluna (toda a equipe atual e a gestão). */
    reordenar: boolean;
    /** Sessão 32a: aceitar ou devolver a tarefa em análise. */
    aprovar: boolean;
    /** Sessão 32a: concluir sem passar por "Em análise". */
    concluiDireto: boolean;
    /** Sessão 32a: tirar o próprio pedido de "Em análise" sem aprovar (responsável da equipe atual). */
    retirar: boolean;
}

/** Contexto que a regra não tira da tarefa: a posição do cargo de quem criou e se o projeto é da Inovação. */
export interface ContextoTarefa {
    /** Posição do cargo em Projetos de quem criou (último cargo se saiu). Ausente = 4 (assessor). */
    posicaoCriador?: number | null;
    /** Projeto de área Inovação ou subárea dela (o líder do projeto não aprova). */
    daInovacao?: boolean;
}

/** Nível no projeto (menor = mais alto): posição do cargo (1 a 3), líder do projeto 3,5, assessor 4. */
export function nivelNoProjeto(posicaoCargo: number | null | undefined, ehLiderDoProjeto: boolean): number {
    const pelaPosicao = Math.min(posicaoCargo ?? 4, 4);
    return ehLiderDoProjeto ? Math.min(pelaPosicao, 3.5) : pelaPosicao;
}

const normalizar = (nome: string) =>
    nome
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase();

/** A área chamada "Inovação" e todas as subáreas dela (sessão 32a: ali o líder do projeto não aprova). */
export function areasDaInovacao(areas: readonly Area[]): Set<string> {
    const resultado = new Set(areas.filter((a) => normalizar(a.nome) === "inovacao").map((a) => a.codigo));
    let cresceu = resultado.size > 0;
    while (cresceu) {
        cresceu = false;
        for (const a of areas) {
            if (a.codigoAreaPai && resultado.has(a.codigoAreaPai) && !resultado.has(a.codigo)) {
                resultado.add(a.codigo);
                cresceu = true;
            }
        }
    }
    return resultado;
}

/**
 * Papel mais forte da pessoa no projeto. A gestão vem primeiro: um gerente que também lidera
 * o projeto conta como "gestao". `membros` só tem a equipe atual, então quem saiu vira "nenhum".
 */
export function papelNoProjeto(usuario: UsuarioAutenticado, projeto: Projeto | null): PapelProjeto {
    // Sem acesso completo ao projeto ninguém tem papel (a gestão de fora também não).
    if (projeto && acessoAoProjeto(usuario, projeto) !== "completo") return "nenhum";
    if (temPermissao(usuario, Permissao.TAREFAS_GERIR_TODAS)) return "gestao";
    if (!projeto) return "nenhum";
    if (projeto.ehLider(usuario.codigo)) return "lider";
    if (projeto.membros.some((m) => m.codigo === usuario.codigo)) return "participante";
    return "nenhum";
}

const NADA: RegrasTarefa = {
    ver: false,
    cronograma: false,
    organizar: false,
    editar: false,
    mudarStatus: false,
    comentar: false,
    reordenar: false,
    aprovar: false,
    concluiDireto: false,
    retirar: false,
};

/**
 * Regras do usuário numa tarefa. `projeto` é o projeto atual (com equipe e líder) da tarefa;
 * nulo só se o projeto sumiu (aí ninguém além do responsável e da gestão vê).
 *
 * Sessão 32a (spec 2026-11-27-tarefas-32a-design.md, seções 5 e 6):
 * - editar/excluir/trocar responsáveis: quem criou (na equipe atual ou gestão) ou quem está acima de quem criou,
 *   pelo nível no projeto (cargo em Projetos; líder entre gerente e assessor);
 * - aprovar: `tarefas.aprovar` ou o líder do projeto comum (fora do geral e da Inovação) que não é responsável;
 * - concluir direto: quem aprova aquela tarefa; o resto vai para "Em análise".
 */
export function regrasTarefa(
    usuario: UsuarioAutenticado,
    tarefa: Tarefa,
    projeto: Projeto | null,
    contexto: ContextoTarefa = {},
): RegrasTarefa {
    const responsavel = tarefa.responsaveis.some((r) => r.codigo === usuario.codigo);

    if (projeto && acessoAoProjeto(usuario, projeto) !== "completo") return { ...NADA };
    const papel = papelNoProjeto(usuario, projeto);
    // Chegar aqui com projeto já é ter acesso completo a ele.
    const verProjeto = projeto !== null;
    const ehLider = !!projeto && projeto.ehLider(usuario.codigo);
    const presidente = usuario.cargo?.posicao === 1;
    const nivel = presidente ? 1 : nivelNoProjeto(cargoNosProjetos(usuario)?.posicao, ehLider);
    const criador = tarefa.criadaPor;
    const criadorLidera = !!criador && !!projeto && projeto.ehLider(criador.codigo);
    const nivelCriador = nivelNoProjeto(contexto.posicaoCriador ?? null, criadorLidera);
    const criou = !!criador && criador.codigo === usuario.codigo;

    const editar = papel !== "nenhum" && (criou || nivel < nivelCriador);
    const comumOuDaArea = !!projeto && !projeto.geralDaArea && !contexto.daInovacao;
    const liderAprova = ehLider && comumOuDaArea && !responsavel;
    const aprovar = verProjeto && (temPermissao(usuario, Permissao.TAREFAS_APROVAR) || liderAprova);
    return {
        ver: papel !== "nenhum" || responsavel || verProjeto,
        cronograma: papel === "gestao" || papel === "lider" || (!!projeto?.geralDaArea && editar),
        organizar: editar,
        editar,
        mudarStatus: editar || (papel !== "nenhum" && responsavel),
        // Comentar exige estar na equipe atual: quem só participou no passado continua lendo, mas não comenta.
        comentar: papel !== "nenhum",
        reordenar: papel !== "nenhum",
        aprovar,
        concluiDireto: aprovar,
        retirar: papel !== "nenhum" && responsavel,
    };
}
