import { carregarConteudo, faltamPermissoes, lerAnexos, lerOpcoes } from "../source/scripts/documentacaoErp";
import { ordenarFases, planejarAnexos, planejarPorChave, planejarRequisitos, resumir } from "../source/scripts/documentacaoErp/planejar";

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

    it("sobra do script (ehDoScript) vira excluir; feito à mão fica", () => {
        const guia = { titulo: "Guia (parte 1)", texto: "g" };
        const acoes = planejarPorChave(
            [guia],
            [existente("1", { titulo: "Guia", texto: "velho" }), existente("2", { titulo: "Guia à mão", texto: "x" })],
            chaveDe,
            (chave) => chave === "Guia" || chave.startsWith("Guia (parte "),
        );
        expect(acoes).toEqual([
            { tipo: "criar", item: guia },
            { tipo: "excluir", codigo: "1", rotulo: "Guia" },
        ]);
    });
});

describe("ordenarFases", () => {
    const f = (codigo: string, nome: string) => ({ codigo, nome });
    it("só as do arquivo, fora de ordem: reordena", () => {
        const r = ordenarFases([f("2", "B"), f("1", "A")], ["A", "B"]);
        expect(r.reordenar).toBe(true);
        expect(r.nomes).toEqual(["A", "B"]);
    });
    it("com fase à mão: mantém a ordem atual e põe as novas no fim", () => {
        const r = ordenarFases([f("2", "B"), f("9", "Minha"), f("1", "A")], ["A", "B", "C"]);
        expect(r.reordenar).toBe(false);
        expect(r.nomes).toEqual(["B", "Minha", "A", "C"]);
    });
    it("já na ordem: nada a reordenar", () => {
        expect(ordenarFases([f("1", "A"), f("2", "B")], ["A", "B"]).reordenar).toBe(false);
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
        const acoes = planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "velho", tarefas: 0 }], new Set(["RF\nvelho"]));
        expect(acoes).toEqual([{ tipo: "excluir", codigo: "1", rotulo: "velho" }]);
    });

    it("retirado com tarefa vira manter_ligado", () => {
        const acoes = planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "velho", tarefas: 2 }], new Set(["RF\nvelho"]));
        expect(acoes).toEqual([{ tipo: "manter_ligado", codigo: "1", rotulo: "velho" }]);
    });

    it("à mão com o mesmo texto e outro tipo fica", () => {
        expect(planejarRequisitos([], [{ codigo: "1", tipo: "RN", texto: "velho", tarefas: 0 }], new Set(["RF\nvelho"]))).toEqual([]);
    });

    it("requisito à mão (fora de criadosPeloScript) fica", () => {
        expect(planejarRequisitos([], [{ codigo: "1", tipo: "RF", texto: "à mão", tarefas: 0 }], new Set(["outro"]))).toEqual([]);
    });
});

describe("planejarAnexos", () => {
    const b = (t: string) => Buffer.from(t);
    it("envia o que falta e não mexe no anexo posto à mão", () => {
        expect(planejarAnexos([{ nome: "a.pdf", conteudo: b("1") }], [{ codigo: "9", nome: "meu.pdf", conteudo: b("x") }])).toEqual({
            enviar: ["a.pdf"],
            excluir: [],
        });
    });
    it("igual: nada a fazer", () => {
        expect(planejarAnexos([{ nome: "a.pdf", conteudo: b("1") }], [{ codigo: "1", nome: "a.pdf", conteudo: b("1") }])).toEqual({
            enviar: [],
            excluir: [],
        });
    });
    it("mesmo tamanho e conteúdo diferente: troca", () => {
        expect(planejarAnexos([{ nome: "a.pdf", conteudo: b("2") }], [{ codigo: "1", nome: "a.pdf", conteudo: b("1") }])).toEqual({
            enviar: ["a.pdf"],
            excluir: ["1"],
        });
    });
    it("rodada anterior parou antes de excluir: só tira a velha", () => {
        const atuais = [
            { codigo: "1", nome: "a.pdf", conteudo: b("1") },
            { codigo: "2", nome: "a.pdf", conteudo: b("2") },
        ];
        expect(planejarAnexos([{ nome: "a.pdf", conteudo: b("2") }], atuais)).toEqual({ enviar: [], excluir: ["1"] });
    });
});

describe("lerAnexos", () => {
    it("arquivo que falta para tudo e diz como gerar", () => {
        expect(() => lerAnexos([{ titulo: "X", anexos: ["nao-existe/x.pdf"] }])).toThrow(/nao-existe\/x\.pdf.*npm run documentos/);
    });
    it("lê o conteúdo com o nome do arquivo", () => {
        const [a] = lerAnexos([{ titulo: "X", anexos: ["docs/README.md"] }]).get("X")!;
        expect(a.nome).toBe("README.md");
        expect(a.conteudo.length).toBeGreaterThan(0);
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
    it("produção com maiúsculas também pede --confirmar", () => {
        expect(() => lerOpcoes(["--gravar"], { ...env, API_URL: "https://ERP.konvexjr.com.br/api" })).toThrow(/--confirmar/);
    });
    it("qualquer endereço fora da máquina pede --confirmar", () => {
        expect(() => lerOpcoes(["--gravar"], { ...env, API_URL: "http://10.0.0.5:5001" })).toThrow(/--confirmar/);
        expect(lerOpcoes(["--gravar"], { ...env, API_URL: "http://127.0.0.1:5002" }).gravar).toBe(true);
    });
    it("produção com --gravar --confirmar: grava", () => {
        expect(lerOpcoes(["--gravar", "--confirmar"], prod).gravar).toBe(true);
    });
});

describe("conteúdo de docs/projeto-erp", () => {
    const c = carregarConteudo();
    const textos = [
        c.projeto.descricao,
        ...c.fases.flatMap((f) => [f.nome, f.entrega]),
        ...c.tarefas.flatMap((t) => [t.titulo, t.descricao, t.prontoQuando]),
        ...c.requisitos.map((r) => r.texto),
        ...c.biblioteca.flatMap((i) => [i.titulo, i.texto]),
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
            expect(["todos", "gestao"]).toContain(i.sigilo);
            expect(i.anexos.length).toBeGreaterThan(0);
            expect(i.titulo.length).toBeLessThanOrEqual(160);
        }
    });
    it("só o manual é aberto a todos", () => {
        expect(c.biblioteca.filter((i) => i.sigilo === "todos").map((i) => i.titulo)).toEqual(["Manual de uso"]);
    });
    it("requisito retirado não continua na lista atual", () => {
        const chave = (r: { tipo: string; texto: string }) => `${r.tipo}\n${r.texto}`;
        const atuais = new Set(c.requisitos.map(chave));
        for (const r of c.antigos) expect(atuais.has(chave(r))).toBe(false);
    });
});

describe("faltamPermissoes", () => {
    it("lista as que faltam para gravar sem aviso a ninguém", () => {
        expect(faltamPermissoes(["projetos.editar", "projetos.liderar"])).toEqual([
            "tarefas.aprovar",
            "biblioteca.usar",
            "biblioteca.gerir",
            "biblioteca.verTodos",
        ]);
        expect(
            faltamPermissoes([
                "projetos.editar",
                "projetos.liderar",
                "tarefas.aprovar",
                "biblioteca.usar",
                "biblioteca.gerir",
                "biblioteca.verTodos",
            ]),
        ).toEqual([]);
    });
});
