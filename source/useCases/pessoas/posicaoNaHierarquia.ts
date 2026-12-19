import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { AlvoDaHierarquia } from "../../shared/seguranca/hierarquia";

/**
 * Posição de cada pessoa na hierarquia, numa leitura só: a do cargo do período aberto; sem cargo aberto
 * (ex.: saiu da EJ, períodos encerrados), a do cargo do período com cargo mais recente. Assim um ex-diretor
 * inativo continua acima do gerente, que não o reativa nem troca o e-mail dele (revisão da 31a).
 * Só períodos gravados contam (os virtuais de quem participa de Projetos, sessão 37, não passam por aqui).
 */
export async function posicoesDosCargos(factory: RepositoryFactoryInterface, codigos: string[]): Promise<Map<string, { posicao: number }>> {
    const quem = new Set(codigos);
    const areas = await factory.criarAreaRepository().listar();
    const periodos = (await factory.criarPeriodoAreaRepository().listarDasAreas(areas.map((a) => a.codigo))).filter(
        (p) => quem.has(p.codigoUsuario) && p.cargo,
    );
    const cargos = new Map((await factory.criarCargoRepository().listar()).map((c) => [c.codigo, c]));
    // Ordem: aberto primeiro; depois o fim mais recente; depois o início mais recente.
    const chave = (p: (typeof periodos)[number]) => [p.aberto ? 1 : 0, p.fim?.getTime() ?? 0, p.inicio.getTime()];
    const maisNovo = (a: (typeof periodos)[number], b: (typeof periodos)[number]) => {
        const [x, y] = [chave(a), chave(b)];
        return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0;
    };
    const maisRecente = new Map<string, (typeof periodos)[number]>();
    for (const p of periodos) {
        const atual = maisRecente.get(p.codigoUsuario);
        if (!atual || maisNovo(p, atual)) maisRecente.set(p.codigoUsuario, p);
    }
    const posicoes = new Map<string, { posicao: number }>();
    for (const [codigo, p] of maisRecente) {
        const cargo = cargos.get(p.cargo!.codigo);
        if (cargo) posicoes.set(codigo, { posicao: cargo.posicao });
    }
    return posicoes;
}

/** A pessoa como a hierarquia a vê (sessão 31a): a posição do cargo atual ou, sem cargo aberto, do último. */
export async function alvoNaHierarquia(factory: RepositoryFactoryInterface, alvo: { codigo: string }): Promise<AlvoDaHierarquia> {
    return { codigo: alvo.codigo, cargo: (await posicoesDosCargos(factory, [alvo.codigo])).get(alvo.codigo) ?? null };
}
