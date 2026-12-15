import { carregarConteudo, lerOpcoes } from "../source/scripts/documentacaoErp";
import { dividirMarkdown, planejarPorChave, planejarRequisitos, resumir } from "../source/scripts/documentacaoErp/planejar";

type Doc = { titulo: string; texto: string };
const chaveDe = (d: Doc) => d.titulo;
const existente = (codigo: string, d: Doc) => ({ codigo, chave: d.titulo, igual: (x: Doc) => x.texto === d.texto });

describe("planejarPorChave", () => {
    it("cria o que falta e atualiza o que mudou", () => {
        const a = { titulo: "A", texto: "novo" };
        const b = { titulo: "B", texto: "b" };
        const acoes = planejarPorChave([a, b], [existente("1", { titulo: "A", texto: "velho" })], chaveDe);
        expect(acoes).toEqual([
            { tipo: "atualizar", codigo: "1", item: a },
            { tipo: "criar", item: b },
        ]);
    });

    it("não toca existente fora da lista", () => {
        expect(planejarPorChave([], [existente("9", { titulo: "Feito à mão", texto: "x" })], chaveDe)).toEqual([]);
    });

    it("estado igual = zero ações", () => {
        const a = { titulo: "A", texto: "a" };
        expect(planejarPorChave([a], [existente("1", a)], chaveDe)).toEqual([]);
    });
});

describe("planejarRequisitos", () => {
    const rf = (texto: string) => ({ tipo: "RF", texto });

    it("texto novo vira criar; igual não gera ação", () => {
        const acoes = planejarRequisitos(
            [rf("Tarefas: a"), rf("Tarefas: b")],
            [{ codigo: "1", tipo: "RF", texto: "Tarefas: a", tarefas: 0 }],
            new Set(),
        );
        expect(acoes).toEqual([{ tipo: "criar", item: rf("Tarefas: b") }]);
    });

    it("mesmo texto com outro tipo é outro requisito", () => {
        const acoes = planejarRequisitos([{ tipo: "RN", texto: "x" }], [{ codigo: "1", tipo: "RF", texto: "x", tarefas: 0 }], new Set());
        expect(acoes).toEqual([{ tipo: "criar", item: { tipo: "RN", texto: "x" } }]);
    });

    it("retirado sem tarefa vira excluir", () => {
        const acoes = planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "velho", tarefas: 0 }], new Set(["velho"]));
        expect(acoes).toEqual([{ tipo: "excluir", codigo: "1", rotulo: "velho" }]);
    });

    it("retirado com tarefa vira manter_ligado", () => {
        const acoes = planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "velho", tarefas: 2 }], new Set(["velho"]));
        expect(acoes).toEqual([{ tipo: "manter_ligado", codigo: "1", rotulo: "velho" }]);
    });

    it("requisito à mão (fora de criadosPeloScript) fica", () => {
        expect(planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "à mão", tarefas: 0 }], new Set(["outro"]))).toEqual([]);
    });
});

describe("dividirMarkdown", () => {
    it("cabe: um item com o título original", () => {
        expect(dividirMarkdown("Guia", "# Guia\n\ntexto", 100)).toEqual([{ titulo: "Guia", conteudo: "# Guia\n\ntexto" }]);
    });

    it("não cabe: partes <= limite, cortes em '## ', títulos 'parte N de M'", () => {
        const secao = (n: number) => `## Seção ${n}\n\n${"x".repeat(40)}`;
        const md = ["# Doc", secao(1), secao(2), secao(3)].join("\n\n");
        const partes = dividirMarkdown("Doc", md, 100);
        expect(partes.length).toBeGreaterThan(1);
        partes.forEach((p, i) => {
            expect(p.conteudo.length).toBeLessThanOrEqual(100);
            expect(p.titulo).toBe(`Doc (parte ${i + 1} de ${partes.length})`);
        });
        partes.slice(1).forEach((p) => expect(p.conteudo.startsWith("## ")).toBe(true));
        expect(partes.map((p) => p.conteudo).join("\n\n")).toBe(md);
    });

    it("seção maior que o limite é cortada em parágrafos", () => {
        const md = ["## Grande", "a".repeat(60), "b".repeat(60), "c".repeat(60)].join("\n\n");
        const partes = dividirMarkdown("Doc", md, 100);
        partes.forEach((p) => expect(p.conteudo.length).toBeLessThanOrEqual(100));
        expect(partes.map((p) => p.conteudo).join("\n\n")).toBe(md);
    });
});

describe("resumir", () => {
    it("conta por tipo", () => {
        expect(
            resumir([
                { tipo: "criar", item: 1 },
                { tipo: "criar", item: 2 },
                { tipo: "excluir", codigo: "x", rotulo: "x" },
            ]),
        ).toEqual({
            criar: 2,
            atualizar: 0,
            excluir: 1,
            manter_ligado: 0,
        });
    });
});

describe("lerOpcoes", () => {
    const env = { API_URL: "http://localhost:5002", ERP_EMAIL: "a@b.c", ERP_SENHA: "x" };
    const prod = { ...env, API_URL: "https://erp.konvexjr.com.br/api" };

    it("falta senha: recusa", () => {
        expect(() => lerOpcoes([], { ...env, ERP_SENHA: "" })).toThrow(/ERP_SENHA/);
    });
    it("produção com --gravar sem --confirmar: recusa", () => {
        expect(() => lerOpcoes(["--gravar"], prod)).toThrow(/--confirmar/);
    });
    it("produção sem --gravar: aceita e não grava", () => {
        expect(lerOpcoes([], prod)).toEqual({ api: prod.API_URL, email: "a@b.c", senha: "x", gravar: false });
    });
    it("produção com --gravar --confirmar: grava", () => {
        expect(lerOpcoes(["--gravar", "--confirmar"], prod).gravar).toBe(true);
    });
});

describe("conteúdo de docs/sistema/projeto-erp", () => {
    const c = carregarConteudo();
    const textos = [
        c.projeto.descricao,
        ...c.fases.flatMap((f) => [f.nome, f.entrega]),
        ...c.tarefas.flatMap((t) => [t.titulo, t.descricao, t.prontoQuando]),
        ...c.requisitos.map((r) => r.texto),
        ...c.biblioteca.map((i) => i.titulo),
    ];

    it("requisitos com tipo válido e texto até 1000 caracteres", () => {
        for (const r of c.requisitos) {
            expect(["RF", "RNF", "RN", "AC"]).toContain(r.tipo);
            expect(r.texto.length).toBeLessThanOrEqual(1000);
        }
    });
    it("sem ponto médio e sem dados do servidor", () => {
        for (const t of textos) {
            expect(t).not.toContain("·");
            expect(t).not.toMatch(/konvex-db|\/docker\/|\.env|VPS/);
        }
    });
    it("toda tarefa aponta para uma fase existente e as datas fazem sentido", () => {
        const fases = new Set(c.fases.map((f) => f.nome));
        for (const t of c.tarefas) {
            expect(fases.has(t.fase)).toBe(true);
            if (t.conclusao) expect(t.conclusao >= t.inicio).toBe(true);
            expect(t.inicio >= c.projeto.dataInicio && (t.conclusao ?? t.inicio) <= c.projeto.dataFim).toBe(true);
        }
    });
    it("títulos únicos e limites das fases e da Biblioteca", () => {
        for (const lista of [c.fases.map((f) => f.nome), c.tarefas.map((t) => t.titulo), c.biblioteca.map((i) => i.titulo)]) {
            expect(new Set(lista).size).toBe(lista.length);
        }
        for (const f of c.fases) {
            expect(f.nome.length).toBeLessThanOrEqual(80);
            expect(f.entrega.length).toBeLessThanOrEqual(300);
        }
        for (const i of c.biblioteca) {
            expect(i.conteudo.length).toBeLessThanOrEqual(50000);
            expect(i.titulo.length).toBeLessThanOrEqual(160);
        }
    });
    it("requisito retirado não continua na lista atual", () => {
        const atuais = new Set(c.requisitos.map((r) => r.texto));
        for (const t of c.antigos) expect(atuais.has(t)).toBe(false);
    });
});
