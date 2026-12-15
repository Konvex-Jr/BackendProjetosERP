// Uso: node scripts/pdf/gerar.mjs <fonte.md> <saida.pdf>   (formato da fonte no README desta pasta)
/* global document, mermaid */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { marked } from "marked";
import { chromium } from "playwright";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const [fonte, saida] = process.argv.slice(2).map((caminho) => resolve(caminho));
if (!fonte || !saida) {
    console.error("Uso: node scripts/pdf/gerar.mjs <fonte.md> <saida.pdf>");
    process.exit(1);
}
const AQUI = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const escapar = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const base64 = (arquivo) => readFileSync(arquivo).toString("base64");

/** Separa o cabeçalho (`chave: valor` entre `---`) do texto. */
function ler(arquivo) {
    const texto = readFileSync(arquivo, "utf8");
    const bloco = /^---\n([\s\S]*?)\n---\n/.exec(texto);
    const dados = Object.fromEntries((bloco?.[1] ?? "").split("\n").map((l) => l.split(/:\s*(.*)/s).slice(0, 2)));
    return { dados, texto: bloco ? texto.slice(bloco[0].length) : texto };
}

/** Links para outros arquivos do repositório não abrem no PDF: fica só o texto. Imagens ganham o caminho completo. */
const resolverCaminhos = (texto, pasta) =>
    texto
        .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => `![${alt}](${pathToFileURL(resolve(pasta, src)).href})`)
        .replace(/(?<!!)\[([^\]]+)\]\((?![a-z]+:)[^)]+\)/g, "$1");

/** `<!-- incluir: x.md -->` vira o conteúdo do arquivo com os títulos um nível abaixo. */
function montar(arquivo) {
    const pasta = dirname(arquivo);
    const { dados, texto } = ler(arquivo);
    const corpo = resolverCaminhos(texto, pasta).replace(/<!-- incluir: (\S+) -->/g, (_, nome) => {
        const outro = resolve(pasta, nome);
        return resolverCaminhos(ler(outro).texto, dirname(outro)).replace(/^(#{1,4}) /gm, "#$1 ");
    });
    return { dados, corpo: corpo.replace(/^# .+\n/m, "") };
}

const { dados, corpo } = montar(fonte);
for (const campo of ["titulo", "subtitulo", "autor", "data"]) {
    if (!dados[campo]) throw new Error(`Falta "${campo}" no começo de ${fonte}.`);
}

const titulos = [];
let figuras = 0;
let h1Incluido = 0;
marked.use({
    renderer: {
        heading({ tokens, depth }) {
            const html = this.parser.parseInline(tokens);
            const id = `t${titulos.length + h1Incluido}`;
            if (depth <= 3) titulos.push({ id, depth, html });
            else h1Incluido += 1;
            return `<h${depth} id="${id}"><i class="marca">@@${id}@@</i>${html}</h${depth}>\n`;
        },
        code({ text, lang }) {
            return lang === "mermaid"
                ? `<div class="diagrama"><pre class="mermaid">${escapar(text)}</pre></div>`
                : `<pre class="cod">${escapar(text)}</pre>`;
        },
        paragraph({ tokens }) {
            if (tokens.length === 1 && tokens[0].type === "image") {
                const { href, text } = tokens[0];
                const classe = /celular/.test(href) ? ' class="alta"' : "";
                return `<figure${classe}><img src="${href}" alt="${escapar(text)}"><figcaption>Figura ${++figuras}. ${escapar(text)}</figcaption></figure>`;
            }
            return `<p>${this.parser.parseInline(tokens)}</p>\n`;
        },
    },
});
// Tabela longa de células curtas (permissões) fica mais junta, para caber numa página.
const corpoHtml = marked
    .parse(corpo)
    .replace(/<table>[\s\S]*?<\/table>/g, (tabela) =>
        tabela.split("<tr>").length > 25 ? tabela.replace("<table>", '<table class="densa">') : tabela,
    );

const inter = join(dirname(require.resolve("@fontsource-variable/inter/package.json")), "files/inter-latin-wght-normal.woff2");
const css = readFileSync(join(AQUI, "estilo.css"), "utf8");

const pagina = (paginas) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(dados.titulo)}</title>
<style>@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${base64(inter)})}
${css}
@page{@bottom-left{content:"Konvex Jr.  |  ${dados.titulo.replace(/"/g, "")}"}}</style></head><body>
<section class="capa">
  <img src="data:image/png;base64,${base64(join(AQUI, "logo.png"))}" alt="Konvex Jr.">
  <div><div class="barra"></div><p class="rot">Sistema interno</p><h1>${escapar(dados.titulo)}</h1><p class="sub">${escapar(dados.subtitulo)}</p></div>
  <div class="pe"><span>${escapar(dados.autor)}</span><span>${escapar(dados.data)}</span></div>
</section>
<nav class="sumario"><p class="tit">Sumário</p>${titulos
    .map((t) => `<a class="n${t.depth}" href="#${t.id}"><span>${t.html}</span><b>${paginas.get(t.id) ?? "00"}</b></a>`)
    .join("\n")}</nav>
<main class="${dados.capitulos ?? ""}">${corpoHtml}</main></body></html>`;

/** Página de cada título, lida das marcas invisíveis do próprio PDF (o navegador não calcula isso no CSS). */
async function localizar(pdf) {
    const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
    const paginas = new Map();
    for (let n = 1; n <= doc.numPages; n++) {
        const { items } = await (await doc.getPage(n)).getTextContent();
        for (const [, id] of items
            .map((i) => i.str)
            .join("")
            .replace(/\s/g, "")
            .matchAll(/@@(t\d+)@@/g))
            paginas.set(id, n);
    }
    return { paginas, total: doc.numPages };
}

mkdirSync(dirname(saida), { recursive: true });
const temporario = saida.replace(/\.pdf$/, ".tmp.html");
const navegador = await chromium.launch({ executablePath: process.env.CHROME });
try {
    const aba = await navegador.newPage();
    const imprimir = async (paginas, semMarcas) => {
        writeFileSync(temporario, pagina(paginas));
        await aba.goto(pathToFileURL(temporario).href, { waitUntil: "load" });
        if (await aba.locator(".mermaid").count()) {
            await aba.addScriptTag({ path: join(dirname(require.resolve("mermaid/package.json")), "dist/mermaid.min.js") });
            await aba.evaluate(async () => {
                mermaid.initialize({
                    startOnLoad: false,
                    theme: "base",
                    themeVariables: {
                        fontFamily: "Inter",
                        fontSize: "14px",
                        primaryColor: "#EAF2FC",
                        primaryBorderColor: "#0E2340",
                        primaryTextColor: "#141C28",
                        lineColor: "#48515E",
                    },
                });
                await mermaid.run();
            });
        }
        const quebradas = await aba.evaluate(async () => {
            await document.fonts.ready;
            return [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src);
        });
        if (quebradas.length) throw new Error(`Imagem não encontrada: ${quebradas.join(", ")}`);
        if (semMarcas) await aba.evaluate(() => document.querySelectorAll(".marca").forEach((m) => m.remove()));
        return aba.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
    };
    const rascunho = await localizar(await imprimir(new Map(), false));
    const faltou = titulos.filter((t) => !rascunho.paginas.has(t.id));
    if (faltou.length) throw new Error(`Título sem página: ${faltou.map((t) => t.html).join(", ")}`);
    const pdf = await imprimir(rascunho.paginas, true);
    // Sem a hora da geração, a mesma fonte dá sempre o mesmo arquivo, e a carga no ERP não reenvia à toa.
    const fixo = Buffer.from(pdf.toString("latin1").replace(/\((D:\d{14})/g, "(D:20260101000000"), "latin1");
    writeFileSync(saida, fixo);
    console.log(`${saida}: ${(await localizar(pdf)).total} páginas`);
} finally {
    await navegador.close();
    rmSync(temporario, { force: true });
}
