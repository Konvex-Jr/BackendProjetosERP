/**
 * Migração 032 (sessão 32a: em análise, posição no quadro, cargos genéricos, área Projetos obrigatória) sobre a 031.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const PASTA = path.resolve(__dirname, "../../migrations");
const ATE_032 = pastaAte("033");
const silencio = () => undefined;

async function bancoNa031(pool: Pool): Promise<string> {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const antigas = mkdtempSync(path.join(tmpdir(), "migracoes-"));
    for (const arquivo of readdirSync(PASTA).filter((a) => a.endsWith(".sql") && a < "032")) {
        copyFileSync(path.join(PASTA, arquivo), path.join(antigas, arquivo));
    }
    await aplicarMigracoes(pool, antigas, silencio);
    return antigas;
}

descrever("migração 032 sobre a 031", () => {
    let pool: Pool;
    let antigas: string;
    const id: Record<string, string> = {};

    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const area = async (nome: string, pai: string | null = null) =>
        (await um("INSERT INTO areas (nome, area_pai_codigo) VALUES ($1, $2) RETURNING codigo", [nome, pai])).codigo;
    const cargo = async (nome: string, posicao: number, teto = 10) =>
        (await um("INSERT INTO cargos (nome, posicao, teto_semanal_horas) VALUES ($1, $2, $3) RETURNING codigo", [nome, posicao, teto]))
            .codigo;
    const pessoa = async (nome: string, status = "ativo", entrada: string | null = "2025-03-01") =>
        (
            await um(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ($1, $2, true, 'h', $3, $4) RETURNING codigo`,
                [nome, `${nome}@x.com`, status, entrada],
            )
        ).codigo;
    const periodo = (usuario: string, codigoArea: string, codigoCargo: string | null, fim: string | null = null) =>
        pool.query(
            "INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio, fim) VALUES ($1, $2, $3, '2025-03-01', $4)",
            [usuario, codigoArea, codigoCargo, fim],
        );

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        antigas = await bancoNa031(pool);

        id.presidencia = await area("Presidência Executiva");
        id.projetos = await area("Projetos");
        id.inovacao = await area("Inovação", id.projetos);
        id.marketing = await area("Marketing");

        id.presidente = await cargo("Presidente", 1, 20);
        id.gerProj = await cargo("Gerente de Projetos", 3, 10);
        id.gerInov = await cargo("Gerente de Inovação", 3, 20);
        id.dirProj = await cargo("Diretor de Projetos", 2, 20);
        id.assessorMkt = await cargo("Assessor de Marketing", 4, 10);
        await pool.query("INSERT INTO cargo_permissoes (cargo_codigo, permissao) VALUES ($1, 'pessoas.ver')", [id.gerProj]);

        id.pres = await pessoa("Pres");
        id.gina = await pessoa("Gina"); // gerente de Inovação: já está na árvore de Projetos
        id.gil = await pessoa("Gil"); // gerente de Projetos, período encerrado como gerente de Inovação
        id.mara = await pessoa("Mara"); // assessora de Marketing, fora de Projetos
        id.sem = await pessoa("Sem", "trainee", null); // sem período nenhum, sem data de entrada
        id.ina = await pessoa("Ina", "inativo"); // inativa: não ganha período
        await periodo(id.pres, id.presidencia, id.presidente);
        await periodo(id.gina, id.inovacao, id.gerInov);
        await periodo(id.gil, id.inovacao, id.gerInov, "2025-06-01");
        await periodo(id.gil, id.projetos, id.gerProj);
        await periodo(id.mara, id.marketing, id.assessorMkt);

        id.projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ('Quadro', 'd', '2026-01-01', '2026-12-01', $1) RETURNING codigo`,
                [id.projetos],
            )
        ).codigo;
        id.entrada = (
            await um(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'A fazer', 'entrada', 0, 'cinza') RETURNING codigo",
                [id.projeto],
            )
        ).codigo;
        await pool.query(
            "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'Fazendo', 'meio', 1, 'azul')",
            [id.projeto],
        );
        await pool.query(
            "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'Concluído', 'concluida', 2, 'verde')",
            [id.projeto],
        );
        // Quadro antigo com coluna comum depois da concluída (antes da 32a dava para marcar qualquer uma como concluída).
        id.projetoVelho = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ('Velho', 'd', '2026-01-01', '2026-12-01', $1) RETURNING codigo`,
                [id.projetos],
            )
        ).codigo;
        for (const [nome, papel, ordem] of [
            ["Entrada", "entrada", 0],
            ["Pronto", "concluida", 1],
            ["Arquivo", "meio", 2],
        ]) {
            await pool.query("INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, $2, $3, $4, 'cinza')", [
                id.projetoVelho,
                nome,
                papel,
                ordem,
            ]);
        }
        for (const [titulo, fim, prioridade] of [
            ["tarde", "2026-12-10", "P1"],
            ["cedo P2", "2026-12-05", "P2"],
            ["cedo P1", "2026-12-05", "P1"],
        ]) {
            await pool.query(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade)
                 VALUES ($1, $2, $3, 'pendente', '2026-12-01', $4, $5)`,
                [titulo, id.projeto, id.entrada, fim, prioridade],
            );
        }

        await aplicarMigracoes(pool, ATE_032, silencio);
    }, 60000);

    afterAll(async () => {
        rmSync(antigas, { recursive: true, force: true });
        await pool?.end();
    });

    test("cria 'Em análise' antes da concluída em todo projeto", async () => {
        const colunas = (
            await pool.query("SELECT nome, papel, ordem, cor FROM colunas_projeto WHERE projeto_codigo = $1 ORDER BY ordem", [id.projeto])
        ).rows;
        expect(colunas).toEqual([
            { nome: "A fazer", papel: "entrada", ordem: 0, cor: "cinza" },
            { nome: "Fazendo", papel: "meio", ordem: 1, cor: "azul" },
            { nome: "Em análise", papel: "analise", ordem: 2, cor: "amarelo" },
            { nome: "Concluído", papel: "concluida", ordem: 3, cor: "verde" },
        ]);
        await expect(
            pool.query(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'Outra', 'analise', 9, 'cinza')",
                [id.projeto],
            ),
        ).rejects.toThrow(/idx_colunas_projeto_analise/);
    });

    test("quadro com coluna depois da concluída: tudo a partir dela anda uma casa, sem ordem repetida", async () => {
        const colunas = (
            await pool.query("SELECT nome, papel, ordem FROM colunas_projeto WHERE projeto_codigo = $1 ORDER BY ordem", [id.projetoVelho])
        ).rows;
        expect(colunas).toEqual([
            { nome: "Entrada", papel: "entrada", ordem: 0 },
            { nome: "Em análise", papel: "analise", ordem: 1 },
            { nome: "Pronto", papel: "concluida", ordem: 2 },
            { nome: "Arquivo", papel: "meio", ordem: 3 },
        ]);
    });

    test("status 'analise' existe e posição numera a coluna por prazo e prioridade", async () => {
        await expect(pool.query("SELECT 'analise'::status_tarefa")).resolves.toBeDefined();
        const tarefas = (await pool.query("SELECT titulo, posicao FROM tarefas ORDER BY posicao")).rows;
        expect(tarefas).toEqual([
            { titulo: "cedo P1", posicao: 0 },
            { titulo: "cedo P2", posicao: 1 },
            { titulo: "tarde", posicao: 2 },
        ]);
    });

    test("junta os cargos nos genéricos pela posição", async () => {
        const ativos = (await pool.query("SELECT nome, posicao, lidera_area, teto_semanal_horas FROM cargos WHERE ativo ORDER BY posicao"))
            .rows;
        expect(ativos).toEqual([
            { nome: "Presidente", posicao: 1, lidera_area: false, teto_semanal_horas: 20 },
            { nome: "Diretor", posicao: 2, lidera_area: true, teto_semanal_horas: 20 },
            { nome: "Gerente", posicao: 3, lidera_area: true, teto_semanal_horas: 20 },
            { nome: "Assessor", posicao: 4, lidera_area: false, teto_semanal_horas: 10 },
        ]);
        const gil = (
            await pool.query(
                `SELECT a.nome AS area, c.nome AS cargo, p.fim FROM periodos_area p JOIN areas a ON a.codigo = p.area_codigo
                 JOIN cargos c ON c.codigo = p.cargo_codigo WHERE p.usuario_codigo = $1 ORDER BY a.nome`,
                [id.gil],
            )
        ).rows;
        expect(gil).toEqual([
            { area: "Inovação", cargo: "Gerente", fim: expect.any(Date) },
            { area: "Projetos", cargo: "Gerente", fim: null },
        ]);
    });

    test("permissões dos genéricos = padrão do nível, com tarefas.aprovar para diretor e gerente", async () => {
        const de = async (nome: string) =>
            (
                await pool.query(
                    "SELECT permissao FROM cargo_permissoes cp JOIN cargos c ON c.codigo = cp.cargo_codigo WHERE c.nome = $1 AND c.ativo ORDER BY 1",
                    [nome],
                )
            ).rows.map((l) => l.permissao);
        const diretor = await de("Diretor");
        const gerente = await de("Gerente");
        const assessor = await de("Assessor");
        expect(diretor).toContain("permissoes.gerir");
        expect(diretor).toContain("tarefas.aprovar");
        expect(gerente).toContain("tarefas.aprovar");
        expect(gerente).toContain("projetos.abrirDaArea");
        expect(gerente).not.toContain("projetos.abrirTodos");
        expect(gerente).not.toContain("permissoes.gerir");
        expect(assessor).toEqual(
            [
                "agenda.ver",
                "biblioteca.usar",
                "capacitacoes.ver",
                "projetos.liderar",
                "projetos.ver",
                "reunioes.criar",
                "tarefas.ver",
            ].sort(),
        );
        expect(await de("Presidente")).toContain("tarefas.aprovar");
    });

    test("Projetos vira obrigatória e quem está fora da árvore ganha período de Assessor", async () => {
        const obrigatorias = (await pool.query("SELECT nome FROM areas WHERE obrigatoria")).rows.map((l) => l.nome);
        expect(obrigatorias).toEqual(["Projetos"]);
        const emProjetos = (
            await pool.query(
                `SELECT u.nome, c.nome AS cargo, p.inicio FROM periodos_area p JOIN usuarios u ON u.codigo = p.usuario_codigo
                 JOIN cargos c ON c.codigo = p.cargo_codigo WHERE p.area_codigo = $1 AND p.fim IS NULL ORDER BY u.nome`,
                [id.projetos],
            )
        ).rows;
        const hoje = (await um("SELECT current_date AS d")).d;
        // DATE vira meia-noite no fuso do processo: compara com uma data lida do próprio banco (o CI roda com e sem TZ).
        const marco = (await um("SELECT DATE '2025-03-01' AS d")).d;
        expect(emProjetos).toEqual([
            { nome: "Gil", cargo: "Gerente", inicio: expect.any(Date) },
            { nome: "Mara", cargo: "Assessor", inicio: marco },
            { nome: "Pres", cargo: "Assessor", inicio: expect.any(Date) },
            { nome: "Sem", cargo: "Assessor", inicio: hoje },
        ]);
    });

    test("aceita os tipos de aviso novos", async () => {
        const tarefa = (await um("SELECT codigo FROM tarefas LIMIT 1")).codigo;
        for (const tipo of ["tarefa_para_aprovar", "tarefa_aprovada", "tarefa_devolvida"]) {
            await expect(
                pool.query("INSERT INTO avisos (usuario_codigo, tipo, tarefa_codigo) VALUES ($1, $2, $3)", [id.gil, tipo, tarefa]),
            ).resolves.toBeDefined();
        }
    });

    test("rodar de novo não quebra nem duplica", async () => {
        const sql = readFileSync(path.join(PASTA, "032_quadro_aprovacao.sql"), "utf8");
        await expect(pool.query(sql)).resolves.toBeDefined();
        const colunas = (await um("SELECT count(*)::int AS n FROM colunas_projeto WHERE projeto_codigo = $1", [id.projeto])).n;
        expect(colunas).toBe(4);
        const genericos = (await um("SELECT count(*)::int AS n FROM cargos WHERE ativo")).n;
        expect(genericos).toBe(4);
    });
});

(URL_TESTE ? describe : describe.skip)("migração 032 com duas áreas Projetos", () => {
    let pool: Pool;
    let antigas: string;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        antigas = await bancoNa031(pool);
        await pool.query("INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('A', 'a@x.com', true, 'h', 'ativo')");
        await pool.query("INSERT INTO areas (nome) VALUES ('Projetos'), (' projetos ')");
    }, 60000);

    afterAll(async () => {
        rmSync(antigas, { recursive: true, force: true });
        await pool?.end();
    });

    test("para com mensagem que cita Projetos", async () => {
        await expect(aplicarMigracoes(pool, ATE_032, silencio)).rejects.toThrow(/Projetos/);
    });
});

(URL_TESTE ? describe : describe.skip)("migração 032 sem área Projetos e com pessoas", () => {
    let pool: Pool;
    let antigas: string;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        antigas = await bancoNa031(pool);
        await pool.query("INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('A', 'a@x.com', true, 'h', 'ativo')");
        await aplicarMigracoes(pool, ATE_032, silencio);
    }, 60000);

    afterAll(async () => {
        rmSync(antigas, { recursive: true, force: true });
        await pool?.end();
    });

    test("cria a área Projetos obrigatória e põe a pessoa nela como Assessor", async () => {
        const linhas = (
            await pool.query(
                `SELECT a.nome AS area, a.obrigatoria, c.nome AS cargo FROM periodos_area p
                 JOIN areas a ON a.codigo = p.area_codigo JOIN cargos c ON c.codigo = p.cargo_codigo`,
            )
        ).rows;
        expect(linhas).toEqual([{ area: "Projetos", obrigatoria: true, cargo: "Assessor" }]);
    });
});
