import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";

// O repositório é público: caminhos, containers e acessos do servidor ficam no material interno, no ERP.
const RAIZ = resolve(__dirname, "..");
const PROIBIDOS = [/\/docker\//, /\/root\//, /root@/, /konvex-(db|backend|frontend)\b/, /evolution-traefik/, /konvex_gestao/];
const arquivos = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.md", "docs/projeto-erp/*.json"], {
    cwd: RAIZ,
    encoding: "utf8",
})
    .split("\n")
    .filter((a) => a && existsSync(resolve(RAIZ, a)));

describe("documentação pública", () => {
    it("encontra os documentos", () => {
        expect(arquivos).toContain("README.md");
    });

    it.each(arquivos)("%s não traz detalhes do servidor", (arquivo) => {
        const texto = readFileSync(resolve(RAIZ, arquivo), "utf8");
        for (const p of PROIBIDOS) expect(texto).not.toMatch(p);
    });

    it.each(arquivos.filter((a) => a.endsWith(".md")))("%s só aponta para arquivos que existem", (arquivo) => {
        const texto = readFileSync(resolve(RAIZ, arquivo), "utf8").replace(/```[\s\S]*?```/g, "");
        const quebrados = [...texto.matchAll(/\]\(([^)\s]+)\)/g)]
            .map((m) => m[1].split("#")[0])
            .filter((alvo) => alvo && !/^[a-z]+:/i.test(alvo))
            .filter((alvo) => !existsSync(resolve(RAIZ, dirname(arquivo), decodeURI(alvo))));
        expect(quebrados).toEqual([]);
    });
});
