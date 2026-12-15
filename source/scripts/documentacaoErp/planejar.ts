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

/** Junta blocos (separados por linha em branco) em partes de até `limite` caracteres. */
function agrupar(blocos: string[], limite: number): string[] {
    const partes: string[] = [];
    let atual = "";
    for (const bloco of blocos) {
        const junto = atual ? `${atual}\n\n${bloco}` : bloco;
        if (junto.length <= limite) atual = junto;
        else {
            if (atual) partes.push(atual);
            atual = bloco;
        }
    }
    if (atual) partes.push(atual);
    return partes;
}

/** Corta o Markdown em itens de até `limite` caracteres, de preferência nas seções `## `. Título "(parte N)" sem o total, para não mudar quando entra uma parte nova. */
export function dividirMarkdown(titulo: string, md: string, limite = 50000): { titulo: string; conteudo: string }[] {
    if (md.length <= limite) return [{ titulo, conteudo: md }];
    const secoes = md.split(/\n\n(?=## )/);
    const blocos = secoes.flatMap((s) => (s.length <= limite ? [s] : agrupar(s.split("\n\n"), limite)));
    const partes = agrupar(blocos, limite);
    const grande = partes.find((p) => p.length > limite);
    if (grande) throw new Error(`Parágrafo maior que ${limite} caracteres em "${titulo}".`);
    return partes.map((conteudo, i) => ({ titulo: `${titulo} (parte ${i + 1})`, conteudo }));
}

export function resumir(acoes: Acao<unknown>[]): { criar: number; atualizar: number; excluir: number; manter_ligado: number } {
    const r = { criar: 0, atualizar: 0, excluir: 0, manter_ligado: 0 };
    for (const a of acoes) r[a.tipo] += 1;
    return r;
}
