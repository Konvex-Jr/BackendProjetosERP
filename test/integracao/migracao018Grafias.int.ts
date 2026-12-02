/**
 * Migração 018 (sessão 23b): cenários que o migracao018.int.ts não cobre. Cada bloco parte de um banco vazio
 * na 017 e confere o estado logo depois da 018 (sem as migrações seguintes). Só SQL puro: nada do repositório
 * nem do catálogo atuais.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { rmSync } from "fs";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 018: grafias e cenários sem avulsa", () => {
    let pool: Pool;
    let ate017: string;
    let ate018: string;

    beforeAll(() => {
        ate017 = pastaAte("018");
        ate018 = pastaAte("019");
    });

    afterAll(async () => {
        for (const pasta of [ate017, ate018]) rmSync(pasta, { recursive: true, force: true });
        await pool?.end();
    });

    /**
     * Banco novo na 017; `preparar` insere os dados antigos; depois aplica a 018. Pool novo por cenário: as
     * migrações antigas criam funções em pg_temp, que ficam presas à conexão.
     */
    async function cenario(preparar: () => Promise<void>): Promise<void> {
        await pool?.end();
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, ate017, silencio);
        await preparar();
        await aplicarMigracoes(pool, ate018, silencio);
    }

    async function inserirArea(nome: string, pai: string | null = null, ativa = true): Promise<string> {
        return (
            await pool.query("INSERT INTO areas (nome, area_pai_codigo, ativa) VALUES ($1, $2, $3) RETURNING codigo", [nome, pai, ativa])
        ).rows[0].codigo;
    }

    async function inserirAvulsa(titulo: string, categoria: string, status = "pendente"): Promise<void> {
        await pool.query(
            `INSERT INTO tarefas (titulo, categoria, status, data_inicio, data_fim) VALUES ($1, $2, $3, '2026-01-01', '2026-02-01')`,
            [titulo, categoria, status],
        );
    }

    async function areas(): Promise<{ nome: string; pai: string | null }[]> {
        return (
            await pool.query(
                `SELECT a.nome, pai.nome AS pai FROM areas a LEFT JOIN areas pai ON pai.codigo = a.area_pai_codigo ORDER BY a.nome COLLATE "C"`,
            )
        ).rows;
    }

    async function gerais(): Promise<{ area: string; nome: string; status: string }[]> {
        return (
            await pool.query(
                `SELECT a.nome AS area, p.nome, p.status::text AS status
                 FROM projetos p JOIN areas a ON a.codigo = p.area_codigo
                 WHERE p.geral_da_area ORDER BY a.nome COLLATE "C"`,
            )
        ).rows;
    }

    async function projetoDa(titulo: string): Promise<{ projeto: string; papel: string }> {
        return (
            await pool.query(
                `SELECT p.nome AS projeto, c.papel FROM tarefas t
                 JOIN projetos p ON p.codigo = t.projeto_codigo
                 JOIN colunas_projeto c ON c.codigo = t.coluna_codigo
                 WHERE t.titulo = $1`,
                [titulo],
            )
        ).rows[0];
    }

    describe("sem tarefa avulsa", () => {
        beforeAll(async () => {
            await cenario(async () => {
                const projetos = await inserirArea("Projetos");
                await inserirArea("Marketing", projetos);
                await inserirArea("Comercial", null, false);
                await pool.query(
                    `INSERT INTO projetos (nome, descricao, data_inicio, data_fim) VALUES ('Site X', 'Cliente', '2026-01-01', '2026-06-01')`,
                );
            });
        }, 60000);

        test("não cria nenhuma área de categoria", async () => {
            expect(await areas()).toEqual([
                { nome: "Comercial", pai: null },
                { nome: "Marketing", pai: "Projetos" },
                { nome: "Projetos", pai: null },
            ]);
        });

        test("cada área existente ganha o geral (arquivado se inativa), com as 4 colunas", async () => {
            expect(await gerais()).toEqual([
                { area: "Comercial", nome: "Comercial · geral", status: "arquivado" },
                { area: "Marketing", nome: "Marketing · geral", status: "em_execucao" },
                { area: "Projetos", nome: "Projetos · geral", status: "em_execucao" },
            ]);
            const semColunas = await pool.query(
                `SELECT p.nome FROM projetos p WHERE (SELECT count(*) FROM colunas_projeto c WHERE c.projeto_codigo = p.codigo) <> 4`,
            );
            expect(semColunas.rows).toEqual([]);
        });

        test("a coluna categoria sai mesmo sem avulsa, e o projeto de cliente segue igual", async () => {
            const col = await pool.query(
                "SELECT 1 FROM information_schema.columns WHERE table_name = 'tarefas' AND column_name = 'categoria'",
            );
            expect(col.rowCount).toBe(0);
            const cliente = (await pool.query("SELECT tipo, geral_da_area FROM projetos WHERE nome = 'Site X'")).rows[0];
            expect(cliente).toEqual({ tipo: "cliente", geral_da_area: false });
        });
    });

    describe("área existente com grafia diferente da categoria", () => {
        beforeAll(async () => {
            await cenario(async () => {
                const projetos = await inserirArea("Projetos");
                await inserirArea("inovacao", projetos);
                await inserirArea("EXECUÇÃO", projetos);
                await inserirAvulsa("Pesquisar IA", "inovacao");
                await inserirAvulsa("Ajudar evento", "execucao", "andamento");
                await inserirAvulsa("Curso", "capacitacao");
            });
        }, 60000);

        test("sem acento e sem maiúsculas casa com a área existente: só cria a que falta", async () => {
            expect(await areas()).toEqual([
                { nome: "Capacitação", pai: "Projetos" },
                { nome: "EXECUÇÃO", pai: "Projetos" },
                { nome: "Projetos", pai: null },
                { nome: "inovacao", pai: "Projetos" },
            ]);
        });

        test("as avulsas vão para o geral da área de grafia diferente, com o nome dela", async () => {
            expect(await projetoDa("Pesquisar IA")).toEqual({ projeto: "inovacao · geral", papel: "entrada" });
            expect(await projetoDa("Ajudar evento")).toEqual({ projeto: "EXECUÇÃO · geral", papel: "meio" });
            expect(await projetoDa("Curso")).toEqual({ projeto: "Capacitação · geral", papel: "entrada" });
        });
    });

    describe("área de categoria inativa", () => {
        beforeAll(async () => {
            await cenario(async () => {
                await inserirArea("Projetos");
                await inserirArea("Inovação", null, false);
                await inserirAvulsa("Pesquisar IA", "inovacao");
            });
        }, 60000);

        test("não cria outra área: a avulsa vai para o geral arquivado da área inativa", async () => {
            expect((await areas()).map((a) => a.nome)).toEqual(["Inovação", "Projetos"]);
            expect((await gerais()).find((g) => g.area === "Inovação")).toEqual({
                area: "Inovação",
                nome: "Inovação · geral",
                status: "arquivado",
            });
            expect(await projetoDa("Pesquisar IA")).toEqual({ projeto: "Inovação · geral", papel: "entrada" });
        });
    });

    describe("sem a área Projetos", () => {
        beforeAll(async () => {
            await cenario(async () => {
                await inserirAvulsa("Pesquisar IA", "inovacao");
                await inserirAvulsa("Ajudar evento", "execucao");
                await inserirAvulsa("Curso", "capacitacao");
            });
        }, 60000);

        // 33d: sem "Projetos", as áreas de categoria nascem como raiz (antes a primeira criada virava pai das outras).
        test("as áreas de categoria ficam sem pai", async () => {
            expect(await areas()).toEqual([
                { nome: "Capacitação", pai: null },
                { nome: "Execução", pai: null },
                { nome: "Inovação", pai: null },
            ]);
            expect(await projetoDa("Curso")).toEqual({ projeto: "Capacitação · geral", papel: "entrada" });
        });
    });

    describe("duas áreas com a mesma grafia normalizada", () => {
        beforeAll(async () => {
            await cenario(async () => {
                await inserirArea("Inovação");
                await inserirArea("inovacao");
                await inserirAvulsa("Pesquisar IA", "inovacao");
            });
        }, 60000);

        // 33d: a escolha é fixa: a ativa e, entre ativas, a primeira pelo nome em ordem de bytes ("I" antes de "i").
        test("não cria área nova e a avulsa vai sempre para o mesmo geral", async () => {
            expect((await areas()).map((a) => a.nome)).toEqual(["Inovação", "inovacao"]);
            expect(await projetoDa("Pesquisar IA")).toEqual({ projeto: "Inovação · geral", papel: "entrada" });
            expect((await pool.query("SELECT count(*)::int AS n FROM tarefas")).rows[0].n).toBe(1);
        });
    });

    describe("duas grafias iguais, uma inativa", () => {
        beforeAll(async () => {
            await cenario(async () => {
                await inserirArea("Inovação", null, false);
                await inserirArea("inovacao");
                await inserirAvulsa("Pesquisar IA", "inovacao");
            });
        }, 60000);

        test("a avulsa vai para o geral da área ativa", async () => {
            expect(await projetoDa("Pesquisar IA")).toEqual({ projeto: "inovacao · geral", papel: "entrada" });
        });
    });
});
