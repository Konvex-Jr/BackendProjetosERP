import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import StatusPessoa, { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import { ErroValidacao } from "../erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../erros/mensagensDeErro";
import Area, { arvoreObrigatoria } from "../../domain/entity/Area";
import Cargo from "../../domain/entity/Cargo";
import PeriodoArea from "../../domain/entity/PeriodoArea";
import { CATALOGO, Permissao } from "./catalogoPermissoes";

/** O cargo atual da pessoa, como as regras precisam dele (sessão 31a). */
export interface CargoDaPessoa {
    codigo: string;
    nome: string;
    /** 1 = presidente; menor = mais alto. */
    posicao: number;
    /** Área do período em que a pessoa tem o cargo: é a que vale para "abre os projetos da área". */
    codigoArea: string;
}

export interface PermissoesDaPessoa {
    permissoes: Permissao[];
    /** O cargo mais alto da pessoa (hierarquia de pessoas, 31a). */
    cargo: CargoDaPessoa | null;
    /**
     * Sessão 32a: o cargo do período na árvore de Projetos (Projetos ou subárea). Decide o nível nos projetos e
     * tarefas e o "abre os projetos da área". Ausente (testes antigos) = vale o `cargo`.
     */
    cargoEmProjetos?: CargoDaPessoa | null;
    /** Sessão 32a: o que a tela mostra como cargo ("Gerente · Pessoas"). */
    cargoExibido?: CargoExibido | null;
}

export interface CargoExibido {
    nome: string;
    area: string;
}

/** Grupos do catálogo que, desde a 32a, vêm do cargo em Projetos (os demais, do cargo mais alto). */
const GRUPOS_DE_PROJETOS = new Set(["Projetos", "Tarefas"]);
const DE_PROJETOS = new Set<Permissao>(CATALOGO.filter((i) => GRUPOS_DE_PROJETOS.has(i.grupo)).map((i) => i.chave));

/** O mais alto (menor posição) entre os períodos abertos com cargo; empate: o primeiro. */
function maisAlto<T extends { cargo: { posicao: number } | null }>(periodos: readonly T[]): T | null {
    let melhor: T | null = null;
    for (const p of periodos) if (p.cargo && (!melhor || p.cargo.posicao < melhor.cargo!.posicao)) melhor = p;
    return melhor;
}

/** Cargo que a tela mostra (sessão 37): o do período aberto da pessoa e a área dele ("Gerente", "Pessoas"). */
export function cargoExibido(periodosAbertos: readonly PeriodoArea[], _areas?: readonly Area[]): CargoExibido | null {
    const escolhido = maisAlto(periodosAbertos.filter((p) => p.aberto && p.cargo));
    return escolhido ? { nome: escolhido.cargo!.nome, area: escolhido.area.nome } : null;
}

/**
 * Permissões que valem para a pessoa agora: fora da EJ, nada; trainee, o conjunto "trainee" (mesmo com cargo).
 * Sessão 32a: um cargo por área. As permissões dos grupos Projetos e Tarefas vêm do cargo em Projetos (sem cargo
 * ali, do conjunto "sem_cargo"); as demais, do cargo mais alto. O presidente (posição 1) fica com as dele inteiras.
 * Os cargos são lidos do repositório a cada chamada: mudar a grade vale no próximo clique.
 */
export async function permissoesEfetivas(
    usuario: { codigo: string; status?: StatusPessoa | string },
    f: RepositoryFactoryInterface,
): Promise<PermissoesDaPessoa> {
    if (usuario.status !== undefined && !STATUS_NA_EJ.includes(usuario.status as StatusPessoa)) {
        return { permissoes: [], cargo: null, cargoEmProjetos: null, cargoExibido: null };
    }
    const abertos = (await f.criarPeriodoAreaRepository().listarAbertosDe([usuario.codigo])).filter(
        (p) => p.aberto && p.codigoUsuario === usuario.codigo,
    );
    const areas = await f.criarAreaRepository().listar();
    const cargos = new Map((await f.criarCargoRepository().listar()).map((c) => [c.codigo, c]));
    // Lê o cargo atual (posição e permissões podem ter mudado depois do período gravado).
    const comCargo = abertos
        .filter((p) => p.cargo && cargos.has(p.cargo.codigo))
        .map((p) => ({ periodo: p, cargo: cargos.get(p.cargo!.codigo)! }));
    const daPessoa = (x: { periodo: PeriodoArea; cargo: Cargo } | null): CargoDaPessoa | null =>
        x ? { codigo: x.cargo.codigo, nome: x.cargo.nome, posicao: x.cargo.posicao, codigoArea: x.periodo.area.codigo } : null;

    const arvore = arvoreObrigatoria(areas);
    const alto = maisAlto(comCargo);
    // Sem área obrigatória (instalação sem a 032 aplicada a dados): tudo vem do cargo mais alto, como na 31a.
    let emProjetos = arvore.size ? maisAlto(comCargo.filter((x) => arvore.has(x.periodo.area.codigo))) : alto;
    let participante: CargoDaPessoa | null = null;
    // Sessão 37: quem é de outra área e tem `projetos.participar` age em Projetos como Assessor.
    if (!emProjetos && alto && !alto.cargo.ehPresidente() && alto.cargo.permissoes.includes(Permissao.PROJETOS_PARTICIPAR)) {
        const areaObrigatoria = areas.find((a) => a.obrigatoria && a.ativa);
        const assessor = [...cargos.values()].find((c) => c.ativo && c.posicao === 4 && c.nome.toLowerCase() === "assessor");
        if (areaObrigatoria && assessor) {
            participante = { codigo: assessor.codigo, nome: assessor.nome, posicao: assessor.posicao, codigoArea: areaObrigatoria.codigo };
            emProjetos = { periodo: alto.periodo, cargo: assessor };
        }
    }
    const resultado = {
        cargo: daPessoa(alto),
        cargoEmProjetos: participante ?? daPessoa(emProjetos),
        cargoExibido: cargoExibido(abertos, areas),
    };

    if (usuario.status === StatusPessoa.TRAINEE) {
        return { permissoes: await f.criarPermissoesRepository().conjunto("trainee"), ...resultado };
    }
    const semCargo = async () => f.criarPermissoesRepository().conjunto("sem_cargo");
    const base = alto ? [...alto.cargo.permissoes] : await semCargo();
    if (alto?.cargo.ehPresidente()) return { permissoes: base, ...resultado };
    const deProjetos = emProjetos ? [...emProjetos.cargo.permissoes] : await semCargo();
    const permissoes = [...base.filter((p) => !DE_PROJETOS.has(p)), ...deProjetos.filter((p) => DE_PROJETOS.has(p))];
    return { permissoes: [...new Set(permissoes)], ...resultado };
}

/** Sessão 31a: só lidera projeto quem tem `projetos.liderar` (antes: todos menos o trainee). 400 LIDER_SEM_PERMISSAO. */
export async function exigirPodeLiderar(
    lider: { codigo: string; status?: StatusPessoa | string },
    f: RepositoryFactoryInterface,
): Promise<void> {
    const { permissoes } = await permissoesEfetivas(lider, f);
    if (!permissoes.includes(Permissao.PROJETOS_LIDERAR)) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.LIDER_SEM_PERMISSAO, "LIDER_SEM_PERMISSAO");
    }
}
