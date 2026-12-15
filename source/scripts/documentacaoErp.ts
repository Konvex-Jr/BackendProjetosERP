/**
 * Carrega a documentação do sistema no próprio ERP, como o projeto interno "ERP Konvex".
 * Fala só com a API.
 * O conteúdo fica em docs/projeto-erp/. Sem --gravar, só mostra o que faria.
 *
 *   API_URL=http://localhost:5002 ERP_EMAIL=... ERP_SENHA=... npm run documentacao:erp [-- --gravar]
 *   Produção: --gravar --confirmar.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { criarApi, Api } from "./documentacaoErp/api";
import {
    Acao,
    AnexoDesejado,
    ordenarFases,
    planejarAnexos,
    planejarPorChave,
    planejarRequisitos,
    RequisitoDesejado,
    resumir,
} from "./documentacaoErp/planejar";

// Fora desta máquina (produção ou qualquer outro servidor), gravar exige --confirmar.
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;
/** Sem estas, o script avisaria outras pessoas (tarefa em análise) ou pararia no meio. */
const NECESSARIAS = [
    "projetos.editar",
    "projetos.liderar",
    "tarefas.aprovar",
    "biblioteca.usar",
    "biblioteca.gerir",
    "biblioteca.verTodos",
];
const TAGS = ["documentacao", "erp"];

export function lerOpcoes(argv: string[], env: NodeJS.ProcessEnv): { api: string; email: string; senha: string; gravar: boolean } {
    const api = (env.API_URL || "http://localhost:5001").replace(/\/$/, "");
    const email = env.ERP_EMAIL ?? "";
    const senha = env.ERP_SENHA ?? "";
    if (!email || !senha) throw new Error("Informe ERP_EMAIL e ERP_SENHA (a conta de quem roda, presidente ou diretor).");
    const gravar = argv.includes("--gravar");
    if (gravar && !LOCAL.test(api) && !argv.includes("--confirmar")) {
        throw new Error("API fora desta máquina: rode primeiro sem --gravar, confira a lista e depois use --gravar --confirmar.");
    }
    return { api, email, senha, gravar };
}

export function faltamPermissoes(permissoes: string[]): string[] {
    return NECESSARIAS.filter((p) => !permissoes.includes(p));
}

type ProjetoConteudo = {
    nome: string;
    area: string;
    classe: string;
    descricao: string;
    dataInicio: string;
    dataFim: string;
    status: string;
};
type FaseConteudo = { nome: string; entrega: string; cor: string };
type TarefaConteudo = { titulo: string; fase: string; descricao: string; prontoQuando: string; inicio: string; conclusao: string | null };
type ItemConteudo = { titulo: string; texto: string; sigilo: string; anexos: string[] };

// Compilado roda de dist/source/scripts; nos testes, de source/scripts.
const RAIZ = resolve(__dirname, __dirname.includes("/dist/") ? "../../.." : "../..");
const PASTA = resolve(RAIZ, "docs/projeto-erp");
const ler = <T>(arquivo: string): T => JSON.parse(readFileSync(resolve(PASTA, arquivo), "utf8"));

/** Lê os anexos de cada item. Faltou algum: para antes de qualquer gravação. */
export function lerAnexos(itens: { titulo: string; anexos: string[] }[], raiz = RAIZ): Map<string, AnexoDesejado[]> {
    const faltam = itens.flatMap((i) => i.anexos).filter((a) => !existsSync(resolve(raiz, a)));
    if (faltam.length) throw new Error(`Faltam arquivos: ${faltam.join(", ")}. Gere com "npm run documentos".`);
    return new Map(itens.map((i) => [i.titulo, i.anexos.map((a) => ({ nome: basename(a), conteudo: readFileSync(resolve(raiz, a)) }))]));
}

export function carregarConteudo() {
    return {
        projeto: ler<ProjetoConteudo>("projeto.json"),
        fases: ler<FaseConteudo[]>("fases.json"),
        tarefas: ler<TarefaConteudo[]>("tarefas.json"),
        requisitos: ler<RequisitoDesejado[]>("requisitos.json"),
        antigos: ler<RequisitoDesejado[]>("requisitos-antigos.json"),
        biblioteca: ler<ItemConteudo[]>("biblioteca.json"),
    };
}

const dia = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : null);
// A tela manda datas ao meio-dia de São Paulo; o mesmo aqui evita trocar o dia.
const meioDia = (d: string) => `${d}T15:00:00.000Z`;

function mostrar(titulo: string, acoes: Acao<any>[], rotulo: (item: any) => string) {
    const r = resumir(acoes);
    console.log(`\n${titulo}: criar ${r.criar}, atualizar ${r.atualizar}, excluir ${r.excluir}, manter ligado ${r.manter_ligado}`);
    for (const a of acoes) {
        if (a.tipo === "criar" || a.tipo === "atualizar") console.log(`  ${a.tipo}: ${rotulo(a.item)}`);
        else if (a.tipo === "excluir") console.log(`  excluir: ${a.rotulo}`);
        else console.log(`  manter (ligado a tarefa, tire a ligação para excluir): ${a.rotulo}`);
    }
    return acoes.length;
}

async function buscarProjeto(api: Api, nome: string) {
    const lista: any[] = await api.exigir("GET", "/projetos");
    return lista.find((p) => p.nome === nome) ?? null;
}

async function main() {
    const opcoes = lerOpcoes(process.argv.slice(2), process.env);
    const c = carregarConteudo();
    const anexos = lerAnexos(c.biblioteca);
    let token: string | null = null;
    const api = criarApi(opcoes.api, () => token);
    const login = await api.exigir("POST", "/auth/login", { email: opcoes.email, senha: opcoes.senha });
    token = login.token;
    const eu: string = login.usuario.codigo;
    console.log(`Entrou como ${login.usuario.nome} em ${opcoes.api}.`);
    const { permissoes } = await api.exigir("GET", "/auth/permissoes");
    const faltam = faltamPermissoes(permissoes ?? []);
    if (faltam.length) throw new Error(`Esta conta não tem ${faltam.join(", ")}. Rode com a conta do presidente ou de um diretor.`);

    const areas: any[] = await api.exigir("GET", "/areas");
    const area = areas.find((a) => a.nome === c.projeto.area);
    if (!area) throw new Error(`Área "${c.projeto.area}" não existe. Crie em Configurações ou ajuste projeto.json.`);
    const classes: any[] = await api.exigir("GET", "/classes-projeto");
    const classe = classes.find((x) => x.nome === c.projeto.classe);
    if (!classe)
        throw new Error(`Classe "${c.projeto.classe}" não existe. Crie em Configurações (Classes de projeto) ou ajuste projeto.json.`);

    const corpoProjeto = {
        nome: c.projeto.nome,
        descricao: c.projeto.descricao,
        dataInicio: meioDia(c.projeto.dataInicio),
        dataFim: meioDia(c.projeto.dataFim),
        status: c.projeto.status,
        tipo: "interno",
        codigoArea: area.codigo,
        codigoClasse: classe.codigo,
    };
    let projeto = await buscarProjeto(api, c.projeto.nome);
    let mudancas = 0;
    if (!projeto) {
        console.log(`\nProjeto: criar "${c.projeto.nome}" (área ${area.nome}, classe ${classe.nome}).`);
        mudancas++;
        if (!opcoes.gravar) {
            console.log(
                `Fases ${c.fases.length}, requisitos ${c.requisitos.length}, tarefas ${c.tarefas.length}, itens da Biblioteca ${c.biblioteca.length}: tudo a criar.`,
            );
            console.log("\nNada gravado. Rode com --gravar.");
            return;
        }
        projeto = await api.exigir("POST", "/projetos", { ...corpoProjeto, codigoLider: eu, codigosMembros: [eu] });
    } else {
        projeto = await api.exigir("GET", `/projetos/${projeto.codigo}`);
        if (projeto.cartao)
            throw new Error(`Esta conta não abre o projeto "${c.projeto.nome}". Rode com quem está na equipe ou abre todos os projetos.`);
        const mudou =
            projeto.descricao !== corpoProjeto.descricao ||
            dia(projeto.dataInicio) !== c.projeto.dataInicio ||
            dia(projeto.dataFim) !== c.projeto.dataFim;
        if (mudou) {
            console.log(`\nProjeto: atualizar descrição e datas de "${c.projeto.nome}".`);
            mudancas++;
            if (opcoes.gravar) await api.exigir("PUT", `/projetos/${projeto.codigo}`, { ...corpoProjeto, status: projeto.status });
        }
    }
    const cod = projeto.codigo as string;

    // Fases: as de fora da lista ficam como estão, na ordem atual, depois das do arquivo.
    const fasesAtuais: any[] = await api.exigir("GET", `/projetos/${cod}/fases`);
    const acoesFases = planejarPorChave(
        c.fases,
        fasesAtuais.map((f) => ({
            codigo: f.codigo,
            chave: f.nome,
            igual: (d: FaseConteudo) => (f.entrega ?? "") === d.entrega && f.cor === d.cor,
        })),
        (d) => d.nome,
    );
    const ordem = ordenarFases(
        fasesAtuais,
        c.fases.map((d) => d.nome),
    );
    mudancas += mostrar("Fases", acoesFases, (d) => d.nome);
    if (ordem.reordenar) {
        console.log("  reordenar: na ordem de fases.json");
        mudancas++;
    }
    if (opcoes.gravar && (acoesFases.length || ordem.reordenar)) {
        const atual = new Map(fasesAtuais.map((f) => [f.nome, f]));
        const doArquivo = new Map(c.fases.map((d) => [d.nome, d]));
        const lista = ordem.nomes.map((nome) => {
            const d = doArquivo.get(nome);
            const f = atual.get(nome);
            return d
                ? { codigo: f?.codigo, nome, entrega: d.entrega, cor: d.cor }
                : { codigo: f.codigo, nome, entrega: f.entrega, cor: f.cor };
        });
        await api.exigir("PUT", `/projetos/${cod}/fases`, { fases: lista, conhecidas: fasesAtuais.map((f) => f.codigo) });
    }
    const fases: any[] = opcoes.gravar ? await api.exigir("GET", `/projetos/${cod}/fases`) : fasesAtuais;
    const codigoFase = (nome: string) => fases.find((f) => f.nome === nome)?.codigo ?? null;

    // Requisitos: ligados a tarefa contam pelas tarefas do projeto (o GET dos requisitos não traz a contagem).
    const tarefasAtuais: any[] = await api.exigir("GET", `/tarefas?codigoProjeto=${cod}&arquivadas=incluir`);
    const ligados = new Map<string, number>();
    for (const t of tarefasAtuais) for (const r of t.requisitos ?? []) ligados.set(r, (ligados.get(r) ?? 0) + 1);
    const reqAtuais: any[] = await api.exigir("GET", `/projetos/${cod}/requisitos`);
    const acoesReq = planejarRequisitos(
        c.requisitos,
        reqAtuais.map((r) => ({ codigo: r.codigo, tipo: r.tipo, texto: r.texto, tarefas: ligados.get(r.codigo) ?? 0 })),
        new Set([...c.requisitos, ...c.antigos].map((r) => `${r.tipo}\n${r.texto}`)),
    );
    mudancas += mostrar("Requisitos", acoesReq, (r) => `${r.tipo} ${r.texto}`);
    if (opcoes.gravar) {
        for (const a of acoesReq) if (a.tipo === "excluir") await api.exigir("DELETE", `/projetos/${cod}/requisitos/${a.codigo}`);
        const novos = acoesReq.flatMap((a) => (a.tipo === "criar" ? [a.item] : []));
        for (const tipo of ["RF", "RNF", "RN", "AC"]) {
            const textos = novos.filter((r) => r.tipo === tipo).map((r) => r.texto);
            if (textos.length) await api.exigir("POST", `/projetos/${cod}/requisitos`, { tipo, textos });
        }
    }

    // Tarefas: concluídas com a data real; abertas com o fim do projeto como prazo (a API exige prazo).
    const igualTarefa = (t: any) => (d: TarefaConteudo) =>
        (t.descricao ?? "") === d.descricao &&
        (t.prontoQuando ?? "") === d.prontoQuando &&
        t.codigoFase === codigoFase(d.fase) &&
        dia(t.dataInicio) === d.inicio &&
        dia(t.dataFim) === (d.conclusao ?? c.projeto.dataFim) &&
        (d.conclusao ? t.status === "concluida" && dia(t.dataConclusao) === d.conclusao : t.status !== "concluida");
    const acoesTarefas = planejarPorChave(
        c.tarefas,
        tarefasAtuais.map((t) => ({ codigo: t.codigo, chave: t.titulo, igual: igualTarefa(t) })),
        (d) => d.titulo,
    );
    mudancas += mostrar("Tarefas", acoesTarefas, (d) => d.titulo);
    if (opcoes.gravar) {
        for (const a of acoesTarefas) {
            if (a.tipo !== "criar" && a.tipo !== "atualizar") continue;
            const d = a.item;
            const corpo = {
                codigoProjeto: cod,
                titulo: d.titulo,
                descricao: d.descricao,
                dataInicio: meioDia(d.inicio),
                dataFim: meioDia(d.conclusao ?? c.projeto.dataFim),
                codigoFase: codigoFase(d.fase),
                prontoQuando: d.prontoQuando,
            };
            let tarefa;
            if (a.tipo === "criar") tarefa = await api.exigir("POST", "/tarefas", { ...corpo, codigosResponsaveis: [eu] });
            else {
                // Edição: mantém responsáveis, coluna e checklist como estão (o GET traz objetos; o PUT pede códigos).
                const t = tarefasAtuais.find((x) => x.codigo === a.codigo);
                tarefa = await api.exigir("PUT", `/tarefas/${a.codigo}`, {
                    ...corpo,
                    status: t.status,
                    codigoColuna: t.coluna?.codigo ?? null,
                    codigosResponsaveis: (t.responsaveis ?? []).map((r: any) => r.codigo ?? r),
                    checklist: (t.checklist ?? []).map((i: any) => ({
                        codigo: i.codigo,
                        texto: i.texto,
                        feito: i.feito,
                        codigoResponsavel: i.responsavel?.codigo ?? null,
                    })),
                    requisitos: t.requisitos,
                    dependeDe: t.dependeDe,
                    horasEstimadas: t.horasEstimadas,
                });
            }
            tarefa = await acertarSituacao(api, tarefa, d.conclusao);
        }
    }

    // Biblioteca, ligada ao projeto.
    const itensAtuais: any[] = await api.exigir("GET", `/biblioteca?projeto=${cod}`);
    const acoesItens = planejarPorChave(
        c.biblioteca,
        itensAtuais.map((i) => ({
            codigo: i.codigo,
            chave: i.titulo,
            igual: (d: ItemConteudo) => i.conteudo === d.texto && i.sigilo === d.sigilo,
        })),
        (d) => d.titulo,
    );
    mudancas += mostrar("Biblioteca", acoesItens, (d) => d.titulo);
    const codigoItem = new Map<string, string>(itensAtuais.map((i) => [i.titulo, i.codigo]));
    if (opcoes.gravar) {
        for (const a of acoesItens) {
            if (a.tipo !== "criar" && a.tipo !== "atualizar") continue;
            const { titulo, texto, sigilo } = a.item;
            const atual = itensAtuais.find((i) => i.titulo === titulo);
            const corpo = { titulo, conteudo: texto, sigilo, links: atual?.links ?? [], tags: atual?.tags ?? TAGS, codigoProjeto: cod };
            if (a.tipo === "criar") codigoItem.set(titulo, (await api.exigir("POST", "/biblioteca", corpo)).codigo);
            else await api.exigir("PUT", `/biblioteca/${a.codigo}`, corpo);
        }
    }
    mudancas += await acertarAnexos(api, c.biblioteca, anexos, codigoItem, opcoes.gravar);

    if (mudancas === 0) console.log("\nNada a mudar.");
    else console.log(opcoes.gravar ? "\nGravado." : "\nNada gravado. Rode com --gravar.");
}

/** Deixa os anexos de cada item iguais aos arquivos locais. Envia o novo antes de excluir o velho. */
async function acertarAnexos(
    api: Api,
    itens: ItemConteudo[],
    anexos: Map<string, AnexoDesejado[]>,
    codigoItem: Map<string, string>,
    gravar: boolean,
): Promise<number> {
    console.log("\nAnexos:");
    let mudancas = 0;
    for (const { titulo } of itens) {
        const desejados = anexos.get(titulo) ?? [];
        const codigo = codigoItem.get(titulo);
        const ficha = codigo ? await api.exigir("GET", `/biblioteca/${codigo}`) : { anexos: [] };
        const atuais = [];
        for (const a of ficha.anexos ?? []) {
            if (desejados.some((d) => d.nome === a.nome)) {
                atuais.push({ codigo: a.codigo, nome: a.nome, conteudo: await api.baixar(`/anexos/${a.codigo}`) });
            }
        }
        const plano = planejarAnexos(desejados, atuais);
        for (const nome of plano.enviar) console.log(`  enviar: ${nome} (${titulo})`);
        if (plano.excluir.length) console.log(`  excluir versão antiga: ${plano.excluir.length} (${titulo})`);
        mudancas += plano.enviar.length + plano.excluir.length;
        if (!gravar) continue;
        for (const d of desejados.filter((x) => plano.enviar.includes(x.nome))) {
            await api.enviarArquivo(`/biblioteca/${codigo}/anexos`, d.nome, d.conteudo);
        }
        for (const velho of plano.excluir) await api.exigir("DELETE", `/anexos/${velho}`);
    }
    if (!mudancas) console.log("  iguais");
    return mudancas;
}

/** Leva a tarefa à situação do conteúdo: concluída na data real, ou aberta. */
async function acertarSituacao(api: Api, tarefa: any, conclusao: string | null) {
    if (!conclusao) {
        if (tarefa.status === "concluida") tarefa = await api.exigir("PATCH", `/tarefas/${tarefa.codigo}/status`, { status: "pendente" });
        return tarefa;
    }
    // Quem roda tem tarefas.aprovar (conferido no início): conclui direto, sem passar por "Em análise".
    if (tarefa.status !== "concluida") tarefa = await api.exigir("PATCH", `/tarefas/${tarefa.codigo}/status`, { status: "concluida" });
    if (tarefa.status !== "concluida") throw new Error(`Não consegui concluir "${tarefa.titulo}" (situação ${tarefa.status}).`);
    if (dia(tarefa.dataConclusao) !== conclusao) {
        tarefa = await api.exigir("PATCH", `/tarefas/${tarefa.codigo}/conclusao`, { dataConclusao: meioDia(conclusao) });
    }
    return tarefa;
}

if (require.main === module) {
    main().catch((e) => {
        console.error(`Erro: ${e.message}`);
        process.exit(1);
    });
}
