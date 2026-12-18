/**
 * Migração 042 (sessão 37: área e cargo só o atual, um período aberto por pessoa, projetos.participar).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import path from "path";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;
const PASTA = path.resolve(__dirname, "../../migrations");

const HOJE = "(now() AT TIME ZONE 'America/Sao_Paulo')::date";

descrever("migração 042", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const todos = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;
    const dia = async (expr: string) => (await um(`SELECT to_char(${expr}, 'YYYY-MM-DD') AS d`)).d as string;

    const pessoa = async (nome: string, status = "ativo") =>
        (
            await um("INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ($1, $2, true, 'h', $3) RETURNING codigo", [
                nome,
                `${nome.toLowerCase().replace(/\s/g, "")}@x.com`,
                status,
            ])
        ).codigo as string;
    const periodo = async (usuario: string, area: string, cargo: string | null, inicio: string, fim: string | null = null) =>
        (
            await um(
                "INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio, fim) VALUES ($1, $2, $3, $4::date, $5::date) RETURNING codigo",
                [usuario, area, cargo, inicio, fim],
            )
        ).codigo as string;
    const abertos = (usuario: string) =>
        todos(
            `SELECT a.nome AS area, c.nome AS cargo, to_char(p.inicio, 'YYYY-MM-DD') AS inicio
               FROM periodos_area p JOIN areas a ON a.codigo = p.area_codigo LEFT JOIN cargos c ON c.codigo = p.cargo_codigo
              WHERE p.usuario_codigo = $1 AND p.fim IS NULL`,
            [usuario],
        );
    const todosOsPeriodos = (usuario: string) =>
        todos(
            `SELECT a.nome AS area, c.nome AS cargo, to_char(p.inicio, 'YYYY-MM-DD') AS inicio, to_char(p.fim, 'YYYY-MM-DD') AS fim
               FROM periodos_area p JOIN areas a ON a.codigo = p.area_codigo LEFT JOIN cargos c ON c.codigo = p.cargo_codigo
              WHERE p.usuario_codigo = $1 ORDER BY p.inicio, a.nome`,
            [usuario],
        );

    async function recomecar() {
        if (pool) await pool.end();
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("042"), silencio);
    }
    async function estruturaBase() {
        id.projetos = (await um("INSERT INTO areas (nome, obrigatoria) VALUES ('Projetos', TRUE) RETURNING codigo")).codigo;
        id.inovacao = (
            await um("INSERT INTO areas (nome, area_pai_codigo) VALUES ('Inovação', $1) RETURNING codigo", [id.projetos])
        ).codigo;
        id.execucao = (
            await um("INSERT INTO areas (nome, area_pai_codigo) VALUES ('Execução', $1) RETURNING codigo", [id.projetos])
        ).codigo;
        id.pessoas = (await um("INSERT INTO areas (nome) VALUES ('Pessoas') RETURNING codigo")).codigo;
        id.comercial = (await um("INSERT INTO areas (nome) VALUES ('Comercial') RETURNING codigo")).codigo;
        id.presidencia = (await um("INSERT INTO areas (nome) VALUES ('Presidência') RETURNING codigo")).codigo;
        const cargo = async (nome: string, posicao: number) =>
            (await um("INSERT INTO cargos (nome, posicao) VALUES ($1, $2) RETURNING codigo", [nome, posicao])).codigo as string;
        id.presidente = await cargo("Presidente", 1);
        id.diretor = await cargo("Diretor", 2);
        id.gerente = await cargo("Gerente", 3);
        id.assessor = await cargo("Assessor", 4);
    }
    const migrar = () => aplicarMigracoes(pool, PASTA, silencio);

    afterAll(async () => {
        if (pool) await pool.end();
    });

    describe("cenários por pessoa", () => {
        const p: Record<string, string> = {};
        let hoje: string;

        beforeAll(async () => {
            await recomecar();
            await estruturaBase();
            hoje = await dia(HOJE);
            p.presidente = await pessoa("Pres");
            await periodo(p.presidente, id.presidencia, id.presidente, "2024-01-01");
            await periodo(p.presidente, id.projetos, id.assessor, "2024-02-01");
            p.diretorProjetos = await pessoa("DiretorProjetos");
            await periodo(p.diretorProjetos, id.projetos, id.diretor, "2024-03-01");
            p.diretorPessoas = await pessoa("DiretorPessoas");
            await periodo(p.diretorPessoas, id.pessoas, id.diretor, "2024-03-01");
            await periodo(p.diretorPessoas, id.projetos, id.assessor, "2024-03-01");
            p.gerenteInovacao = await pessoa("GerenteInovacao");
            await periodo(p.gerenteInovacao, id.inovacao, id.gerente, "2024-04-01");
            p.assessorExecucao = await pessoa("AssessorExecucao");
            await periodo(p.assessorExecucao, id.execucao, id.assessor, "2024-05-01");
            p.semCargo = await pessoa("SemCargo");
            await periodo(p.semCargo, id.comercial, null, "2024-06-01");
            p.semPeriodo = await pessoa("SemPeriodo");
            p.fimFuturo = await pessoa("FimFuturo");
            await periodo(p.fimFuturo, id.execucao, id.assessor, "2024-07-01", "2099-01-01");
            p.comecouHoje = await pessoa("ComecouHoje");
            await periodo(p.comecouHoje, id.pessoas, id.diretor, "2024-03-01");
            await pool.query(`INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio) VALUES ($1, $2, $3, ${HOJE})`, [
                p.comecouHoje,
                id.projetos,
                id.assessor,
            ]);
            p.inativo = await pessoa("Inativo", "inativo");
            await periodo(p.inativo, id.pessoas, id.diretor, "2024-01-01", "2024-06-01");
            p.gerentePessoas = await pessoa("GerentePessoas");
            await periodo(p.gerentePessoas, id.pessoas, id.gerente, "2024-03-01");
            await periodo(p.gerentePessoas, id.projetos, id.assessor, "2024-03-01");
            p.doisGerentes = await pessoa("DoisGerentes");
            await periodo(p.doisGerentes, id.inovacao, id.gerente, "2024-03-01");
            await periodo(p.doisGerentes, id.comercial, id.gerente, "2024-04-01");
            p.trainee = await pessoa("Trainee", "trainee");
            await periodo(p.trainee, id.projetos, id.assessor, "2024-03-01");
            p.futuro = await pessoa("Futuro");
            await periodo(p.futuro, id.execucao, id.assessor, "2024-03-01");
            await periodo(p.futuro, id.comercial, id.diretor, "2099-01-01");
            p.soFuturo = await pessoa("SoFuturo");
            await periodo(p.soFuturo, id.comercial, id.diretor, "2099-01-01");
            p.inativoAberto = await pessoa("InativoAberto", "inativo");
            await periodo(p.inativoAberto, id.pessoas, id.diretor, "2024-01-01");
            await periodo(p.inativoAberto, id.comercial, null, "2024-02-01");
            await migrar();
        });

        it("presidente fica só Presidente, Assessor fechado hoje", async () => {
            expect(await abertos(p.presidente)).toEqual([{ area: "Presidência", cargo: "Presidente", inicio: "2024-01-01" }]);
            const fechado = (await todosOsPeriodos(p.presidente)).find((x) => x.area === "Projetos");
            expect(fechado).toEqual({ area: "Projetos", cargo: "Assessor", inicio: "2024-02-01", fim: hoje });
        });

        it("diretor em Projetos mantém o período", async () => {
            expect(await abertos(p.diretorProjetos)).toEqual([{ area: "Projetos", cargo: "Diretor", inicio: "2024-03-01" }]);
        });

        it("diretor de fora de Projetos vira Assessor na própria área, desde hoje", async () => {
            expect(await abertos(p.diretorPessoas)).toEqual([{ area: "Pessoas", cargo: "Assessor", inicio: hoje }]);
            const todosDele = await todosOsPeriodos(p.diretorPessoas);
            expect(todosDele).toContainEqual({ area: "Pessoas", cargo: "Diretor", inicio: "2024-03-01", fim: hoje });
            expect(todosDele).toContainEqual({ area: "Projetos", cargo: "Assessor", inicio: "2024-03-01", fim: hoje });
        });

        it("gerente de subárea mantém o cargo", async () => {
            expect(await abertos(p.gerenteInovacao)).toEqual([{ area: "Inovação", cargo: "Gerente", inicio: "2024-04-01" }]);
        });

        it("assessor numa subárea mantém o período", async () => {
            expect(await abertos(p.assessorExecucao)).toEqual([{ area: "Execução", cargo: "Assessor", inicio: "2024-05-01" }]);
        });

        it("período sem cargo vira Assessor na mesma área", async () => {
            expect(await abertos(p.semCargo)).toEqual([{ area: "Comercial", cargo: "Assessor", inicio: hoje }]);
        });

        it("ativo sem período vira Assessor em Projetos desde hoje", async () => {
            expect(await abertos(p.semPeriodo)).toEqual([{ area: "Projetos", cargo: "Assessor", inicio: hoje }]);
        });

        it("período com fim futuro vira aberto", async () => {
            expect(await abertos(p.fimFuturo)).toEqual([{ area: "Execução", cargo: "Assessor", inicio: "2024-07-01" }]);
        });

        it("período que começou hoje e precisa fechar é apagado", async () => {
            expect(await todosOsPeriodos(p.comecouHoje)).toEqual(
                [
                    { area: "Pessoas", cargo: "Assessor", inicio: hoje, fim: null },
                    { area: "Pessoas", cargo: "Diretor", inicio: "2024-03-01", fim: hoje },
                ].sort((a, b) => a.inicio.localeCompare(b.inicio)),
            );
        });

        it("inativo não muda", async () => {
            expect(await todosOsPeriodos(p.inativo)).toEqual([
                { area: "Pessoas", cargo: "Diretor", inicio: "2024-01-01", fim: "2024-06-01" },
            ]);
        });

        it("gerente de fora de Projetos fica só com o cargo de gerente", async () => {
            expect(await abertos(p.gerentePessoas)).toEqual([{ area: "Pessoas", cargo: "Gerente", inicio: "2024-03-01" }]);
        });

        it("com dois gerentes fica o de fora da árvore de Projetos", async () => {
            expect(await abertos(p.doisGerentes)).toEqual([{ area: "Comercial", cargo: "Gerente", inicio: "2024-04-01" }]);
        });

        it("trainee com Assessor em Projetos mantém o período", async () => {
            expect(await abertos(p.trainee)).toEqual([{ area: "Projetos", cargo: "Assessor", inicio: "2024-03-01" }]);
        });

        it("período com início no futuro nunca é o que fica", async () => {
            expect(await abertos(p.futuro)).toEqual([{ area: "Execução", cargo: "Assessor", inicio: "2024-03-01" }]);
            expect(await todosOsPeriodos(p.futuro)).toHaveLength(1);
        });

        it("só com período futuro: Assessor em Projetos desde hoje, o futuro apagado", async () => {
            expect(await todosOsPeriodos(p.soFuturo)).toEqual([{ area: "Projetos", cargo: "Assessor", inicio: hoje, fim: null }]);
        });

        it("inativo com períodos abertos (um sem cargo) fica sem nenhum aberto e a migração passa", async () => {
            expect(await abertos(p.inativoAberto)).toEqual([]);
            expect(await todosOsPeriodos(p.inativoAberto)).toEqual([
                { area: "Pessoas", cargo: "Diretor", inicio: "2024-01-01", fim: hoje },
                { area: "Comercial", cargo: null, inicio: "2024-02-01", fim: hoje },
            ]);
        });

        it("ninguém fica com dois períodos abertos e o índice barra o segundo", async () => {
            const dupla = await todos("SELECT usuario_codigo FROM periodos_area WHERE fim IS NULL GROUP BY 1 HAVING count(*) > 1");
            expect(dupla).toEqual([]);
            const erro = await pool
                .query("INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio) VALUES ($1, $2, $3, '2030-01-01')", [
                    p.gerenteInovacao,
                    id.comercial,
                    id.assessor,
                ])
                .then(() => null)
                .catch((e) => e.code as string);
            expect(erro).toBe("23505");
        });

        it("período aberto exige cargo", async () => {
            const erro = await pool
                .query(
                    "INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio) VALUES ($1, $2, NULL, '2020-01-01')",
                    [p.inativo, id.comercial],
                )
                .then(() => null)
                .catch((e) => e.code as string);
            expect(erro).toBe("23514");
        });

        it("projetos.participar entra em todos os cargos e nos conjuntos sem cargo e trainee", async () => {
            const sem = await um(
                "SELECT count(*)::int AS n FROM cargos c WHERE NOT EXISTS (SELECT 1 FROM cargo_permissoes x WHERE x.cargo_codigo = c.codigo AND x.permissao = 'projetos.participar')",
            );
            expect(sem.n).toBe(0);
            const conjuntos = await todos("SELECT conjunto FROM conjunto_permissoes WHERE permissao = 'projetos.participar' ORDER BY 1");
            expect(conjuntos.map((c) => c.conjunto)).toEqual(["sem_cargo", "trainee"]);
        });

        it("pedidos de período saem do banco", async () => {
            expect((await um("SELECT to_regclass('pedidos_periodo') AS t")).t).toBeNull();
            const coluna = await todos(
                "SELECT 1 FROM information_schema.columns WHERE table_name = 'avisos' AND column_name = 'pedido_codigo'",
            );
            expect(coluna).toEqual([]);
        });
    });

    it("apaga avisos de período e barra o tipo", async () => {
        await recomecar();
        await estruturaBase();
        const ana = await pessoa("Ana");
        await periodo(ana, id.projetos, id.assessor, "2024-01-01");
        await pool.query("INSERT INTO avisos (usuario_codigo, tipo) VALUES ($1, 'periodo_aprovado'), ($1, 'capacitacao_nova')", [ana]);
        await migrar();
        expect((await todos("SELECT tipo FROM avisos")).map((a) => a.tipo)).toEqual(["capacitacao_nova"]);
        const erro = await pool
            .query("INSERT INTO avisos (usuario_codigo, tipo) VALUES ($1, 'periodo_aprovado')", [ana])
            .then(() => null)
            .catch((e) => e.code as string);
        expect(erro).toBe("23514");
    });

    it("falha com mensagem clara quando falta o cargo Assessor de posição 4", async () => {
        await recomecar();
        await estruturaBase();
        await pool.query("UPDATE cargos SET ativo = FALSE WHERE nome = 'Assessor'");
        await pessoa("Ana");
        await expect(migrar()).rejects.toThrow("Migração 042: cargo Assessor (posição 4) não encontrado");
    });

    it("banco novo, sem pessoas, migra sem cargo Assessor", async () => {
        await recomecar();
        await migrar();
        expect((await um("SELECT to_regclass('pedidos_periodo') AS t")).t).toBeNull();
    });
});
