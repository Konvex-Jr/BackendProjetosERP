/**
 * Carrega a documentação do sistema no próprio ERP, como o projeto interno "ERP Konvex"
 * (spec docs/superpowers/specs/2026-12-15-documentacao-erp-design.md). Fala só com a API.
 * O conteúdo fica em docs/sistema/projeto-erp/. Sem --gravar, só mostra o que faria.
 *
 *   API_URL=http://localhost:5002 ERP_EMAIL=... ERP_SENHA=... npm run documentacao:erp [-- --gravar]
 *   Produção: --gravar --confirmar.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { criarApi, Api } from "./documentacaoErp/api";
import { Acao, dividirMarkdown, planejarPorChave, planejarRequisitos, RequisitoDesejado, resumir } from "./documentacaoErp/planejar";

const PRODUCAO = /erp\.konvexjr|konvexjr\.com\.br\/api/;
const TAGS = ["documentacao", "erp"];

export function lerOpcoes(argv: string[], env: NodeJS.ProcessEnv): { api: string; email: string; senha: string; gravar: boolean } {
    const api = (env.API_URL || "http://localhost:5001").replace(/\/$/, "");
    const email = env.ERP_EMAIL ?? "";
    const senha = env.ERP_SENHA ?? "";
    if (!email || !senha) throw new Error("Informe ERP_EMAIL e ERP_SENHA (a conta de quem roda, presidente ou diretor).");
    const gravar = argv.includes("--gravar");
    if (gravar && PRODUCAO.test(api) && !argv.includes("--confirmar")) {
        throw new Error("API de produção: rode primeiro sem --gravar, confira a lista e depois use --gravar --confirmar.");
    }
    return { api, email, senha, gravar };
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
type ItemConteudo = { titulo: string; arquivo: string; sigilo: string; link: string };
type ItemPronto = { titulo: string; conteudo: string; sigilo: string; links: string[] };

// Compilado roda de dist/source/scripts; nos testes, de source/scripts.
const RAIZ = resolve(__dirname, __dirname.includes("/dist/") ? "../../.." : "../..");
const PASTA = resolve(RAIZ, "docs/sistema/projeto-erp");
const ler = <T>(arquivo: string): T => JSON.parse(readFileSync(resolve(PASTA, arquivo), "utf8"));

export function carregarConteudo() {
    const biblioteca = ler<ItemConteudo[]>("biblioteca.json").flatMap((i) =>
        dividirMarkdown(i.titulo, readFileSync(resolve(RAIZ, i.arquivo), "utf8").trim()).map((p): ItemPronto => ({
            titulo: p.titulo,
            conteudo: p.conteudo,
            sigilo: i.sigilo,
            links: [i.link],
        })),
    );
    return {
        projeto: ler<ProjetoConteudo>("projeto.json"),
        fases: ler<FaseConteudo[]>("fases.json"),
        tarefas: ler<TarefaConteudo[]>("tarefas.json"),
        requisitos: ler<RequisitoDesejado[]>("requisitos.json"),
        antigos: ler<string[]>("requisitos-antigos.json"),
        biblioteca,
    };
}

const dia = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : null);
// A tela manda datas ao meio-dia de São Paulo; o mesmo aqui evita trocar o dia.
const meioDia = (d: string) => `${d}T15:00:00.000Z`;
const mesmaLista = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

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
    let token: string | null = null;
    const api = criarApi(opcoes.api, () => token);
    const login = await api.exigir("POST", "/auth/login", { email: opcoes.email, senha: opcoes.senha });
    token = login.token;
    const eu: string = login.usuario.codigo;
    console.log(`Entrou como ${login.usuario.nome} em ${opcoes.api}.`);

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
        const mudou =
            projeto.descricao !== corpoProjeto.descricao ||
            dia(projeto.dataInicio) !== c.projeto.dataInicio ||
            dia(projeto.dataFim) !== c.projeto.dataFim;
        if (mudou) {
            console.log(`\nProjeto: atualizar descrição e datas de "${c.projeto.nome}".`);
            mudancas++;
            if (opcoes.gravar)
                await api.exigir("PUT", `/projetos/${projeto.codigo}`, { ...projeto, ...corpoProjeto, status: projeto.status });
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
    const ordemMudou = !mesmaLista(
        fasesAtuais.filter((f) => c.fases.some((d) => d.nome === f.nome)).map((f) => f.nome),
        c.fases.map((d) => d.nome),
    );
    mudancas += mostrar("Fases", acoesFases, (d) => d.nome);
    if (opcoes.gravar && (acoesFases.length || ordemMudou)) {
        const porNome = new Map(fasesAtuais.map((f) => [f.nome, f]));
        const doArquivo = c.fases.map((d) => ({ codigo: porNome.get(d.nome)?.codigo, nome: d.nome, entrega: d.entrega, cor: d.cor }));
        const resto = fasesAtuais.filter((f) => !c.fases.some((d) => d.nome === f.nome));
        await api.exigir("PUT", `/projetos/${cod}/fases`, {
            fases: [...doArquivo, ...resto],
            conhecidas: fasesAtuais.map((f) => f.codigo),
        });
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
        new Set([...c.requisitos.map((r) => r.texto), ...c.antigos]),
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
                codigosResponsaveis: [eu],
                codigoFase: codigoFase(d.fase),
                prontoQuando: d.prontoQuando,
            };
            let tarefa =
                a.tipo === "criar"
                    ? await api.exigir("POST", "/tarefas", corpo)
                    : await api.exigir("PUT", `/tarefas/${a.codigo}`, { ...tarefasAtuais.find((t) => t.codigo === a.codigo), ...corpo });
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
            igual: (d: ItemPronto) => i.conteudo === d.conteudo && i.sigilo === d.sigilo && mesmaLista(i.links ?? [], d.links),
        })),
        (d) => d.titulo,
    );
    mudancas += mostrar("Biblioteca", acoesItens, (d) => d.titulo);
    if (opcoes.gravar) {
        for (const a of acoesItens) {
            if (a.tipo !== "criar" && a.tipo !== "atualizar") continue;
            const corpo = { ...a.item, tags: TAGS, codigoProjeto: cod };
            if (a.tipo === "criar") await api.exigir("POST", "/biblioteca", corpo);
            else await api.exigir("PUT", `/biblioteca/${a.codigo}`, corpo);
        }
    }

    if (mudancas === 0) console.log("\nNada a mudar.");
    else console.log(opcoes.gravar ? "\nGravado." : "\nNada gravado. Rode com --gravar.");
}

/** Leva a tarefa à situação do conteúdo: concluída na data real, ou aberta. */
async function acertarSituacao(api: Api, tarefa: any, conclusao: string | null) {
    if (!conclusao) {
        if (tarefa.status === "concluida") tarefa = await api.exigir("PATCH", `/tarefas/${tarefa.codigo}/status`, { status: "pendente" });
        return tarefa;
    }
    // Responsável que lidera vai para "Em análise" (regra da 32a); quem roda é gestão e aprova em seguida.
    for (let i = 0; i < 2 && tarefa.status !== "concluida"; i++) {
        tarefa = await api.exigir("PATCH", `/tarefas/${tarefa.codigo}/status`, { status: "concluida" });
    }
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
