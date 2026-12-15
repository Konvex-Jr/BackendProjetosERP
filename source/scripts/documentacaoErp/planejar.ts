/**
 * Funções puras da carga da documentação no ERP: comparam o conteúdo do repositório com o que já está
 * no projeto e dizem o que criar, atualizar ou excluir. O script só mexe no que ele mesmo criou.
 */

export type Acao<T> =
    | { tipo: "criar"; item: T }
    | { tipo: "atualizar"; codigo: string; item: T }
    | { tipo: "excluir"; codigo: string; rotulo: string }
    | { tipo: "manter_ligado"; codigo: string; rotulo: string };

export type Existente<T> = { codigo: string; chave: string; igual: (d: T) => boolean };

/**
 * Casa pela chave (nome ou título). Existente fora da lista só é excluído se `ehDoScript` disser que ele é
 * sobra do próprio script (ex.: partes antigas de um documento); feito à mão nunca é tocado.
 */
export function planejarPorChave<T>(
    desejados: T[],
    existentes: Existente<T>[],
    chaveDe: (d: T) => string,
    ehDoScript: (chave: string) => boolean = () => false,
): Acao<T>[] {
    const porChave = new Map(existentes.map((e) => [e.chave, e]));
    const desejadas = new Set(desejados.map(chaveDe));
    const acoes: Acao<T>[] = [];
    for (const item of desejados) {
        const atual = porChave.get(chaveDe(item));
        if (!atual) acoes.push({ tipo: "criar", item });
        else if (!atual.igual(item)) acoes.push({ tipo: "atualizar", codigo: atual.codigo, item });
    }
    for (const e of existentes) {
        if (!desejadas.has(e.chave) && ehDoScript(e.chave)) acoes.push({ tipo: "excluir", codigo: e.codigo, rotulo: e.chave });
    }
    return acoes;
}

/**
 * Ordem das fases a gravar. Só reordena quando todas as fases do projeto são do arquivo; com alguma fase
 * feita à mão, mantém a ordem atual e põe as novas no fim.
 */
export function ordenarFases(atuais: { codigo: string; nome: string }[], doArquivo: string[]): { nomes: string[]; reordenar: boolean } {
    const atuaisNomes = atuais.map((f) => f.nome);
    const novas = doArquivo.filter((n) => !atuaisNomes.includes(n));
    const temAMao = atuaisNomes.some((n) => !doArquivo.includes(n));
    if (temAMao) return { nomes: [...atuaisNomes, ...novas], reordenar: false };
    const naOrdemDoArquivo = doArquivo.filter((n) => atuaisNomes.includes(n));
    const reordenar = naOrdemDoArquivo.some((n, i) => n !== atuaisNomes[i]);
    return { nomes: doArquivo, reordenar };
}

export type RequisitoDesejado = { tipo: string; texto: string };
export type RequisitoExistente = { codigo: string; tipo: string; texto: string; tarefas: number };

/**
 * Requisito não tem campo livre para identificador: casa por tipo e texto exatos. Só exclui o que o script
 * criou (`criadosPeloScript`: chaves `tipo\ntexto` do arquivo atual e dos retirados); ligado a tarefa fica e é listado.
 */
export function planejarRequisitos(
    desejados: RequisitoDesejado[],
    existentes: RequisitoExistente[],
    criadosPeloScript: Set<string>,
): Acao<RequisitoDesejado>[] {
    const chave = (r: { tipo: string; texto: string }) => `${r.tipo}\n${r.texto}`;
    const desejadas = new Set(desejados.map(chave));
    const atuais = new Set(existentes.map(chave));
    const acoes: Acao<RequisitoDesejado>[] = desejados.filter((d) => !atuais.has(chave(d))).map((item) => ({ tipo: "criar", item }));
    for (const e of existentes) {
        if (desejadas.has(chave(e)) || !criadosPeloScript.has(chave(e))) continue;
        acoes.push({ tipo: e.tarefas > 0 ? "manter_ligado" : "excluir", codigo: e.codigo, rotulo: e.texto });
    }
    return acoes;
}

export type AnexoDesejado = { nome: string; conteudo: Buffer };
export type AnexoAtual = { codigo: string; nome: string; conteudo: Buffer };

/**
 * Anexos de um item: envia o que falta ou mudou de conteúdo e tira a versão velha de mesmo nome.
 * Anexo com outro nome foi posto à mão e não é tocado.
 */
export function planejarAnexos(desejados: AnexoDesejado[], atuais: AnexoAtual[]): { enviar: string[]; excluir: string[] } {
    const enviar: string[] = [];
    const excluir: string[] = [];
    for (const d of desejados) {
        const mesmos = atuais.filter((a) => a.nome === d.nome);
        const igual = mesmos.find((a) => a.conteudo.equals(d.conteudo));
        if (!igual) enviar.push(d.nome);
        excluir.push(...mesmos.filter((a) => a !== igual).map((a) => a.codigo));
    }
    return { enviar, excluir };
}

export function resumir(acoes: Acao<unknown>[]): { criar: number; atualizar: number; excluir: number; manter_ligado: number } {
    const r = { criar: 0, atualizar: 0, excluir: 0, manter_ligado: 0 };
    for (const a of acoes) r[a.tipo] += 1;
    return r;
}
