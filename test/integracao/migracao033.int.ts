/**
 * Migração 033 (sessão 32b: histórico das tarefas, lixeira, fim da dificuldade e do teto) sobre a 032.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import path from "path";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const PASTA = path.resolve(__dirname, "../../migrations");
const silencio = () => undefined;

descrever("migração 033 sobre a 032", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    let checksAntes: string[] = [];

    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const checksDeTarefas = async () =>
        (
            await pool.query(`SELECT conname FROM pg_constraint WHERE conrelid = 'tarefas'::regclass AND contype = 'c' ORDER BY conname`)
        ).rows.map((r) => r.conname as string);

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("033"), silencio);

        const area = (await um("INSERT INTO areas (nome) VALUES ('Projetos') RETURNING codigo")).codigo;
        id.ana = (
            await um(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo', '2025-03-01') RETURNING codigo`,
            )
        ).codigo;
        id.projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ('Quadro', 'd', '2026-01-01', '2026-12-01', $1) RETURNING codigo`,
                [area],
            )
        ).codigo;
        const coluna = async (papel: string, ordem = papel === "entrada" ? 0 : 1) =>
            (
                await um(
                    "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, $2, $3, $4, 'cinza') RETURNING codigo",
                    [id.projeto, papel, papel, ordem],
                )
            ).codigo;
        id.aberta = (
            await um(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade,
                                      criada_por_codigo, dificuldade)
                 VALUES ('Aberta', $1, $2, 'pendente', '2026-11-02', '2026-11-20', 'P3', $3, 'media') RETURNING codigo`,
                [id.projeto, await coluna("entrada"), id.ana],
            )
        ).codigo;
        id.concluida = (
            await um(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade,
                                      data_conclusao, criada_por_codigo)
                 VALUES ('Feita', $1, $2, 'concluida', '2026-10-01', '2026-10-10', 'P3', '2026-10-05', $3) RETURNING codigo`,
                [id.projeto, await coluna("concluida"), id.ana],
            )
        ).codigo;
        const cargo = (await um("INSERT INTO cargos (nome, posicao, teto_semanal_horas) VALUES ('Gerente', 3, 10) RETURNING codigo"))
            .codigo;
        await pool.query("INSERT INTO cargo_permissoes (cargo_codigo, permissao) VALUES ($1, 'config.dificuldade')", [cargo]);
        checksAntes = await checksDeTarefas();

        await aplicarMigracoes(pool, PASTA, silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    const eventos = async (tarefa: string) =>
        (
            await pool.query(
                `SELECT tipo, to_char(em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS dia, autor_codigo, titulo, projeto_codigo
                 FROM tarefa_eventos WHERE tarefa_codigo = $1 ORDER BY em`,
                [tarefa],
            )
        ).rows;

    it("carrega criada para a tarefa aberta, com a data de início e quem criou", async () => {
        expect(await eventos(id.aberta)).toEqual([
            { tipo: "criada", dia: "2026-11-02", autor_codigo: id.ana, titulo: "Aberta", projeto_codigo: id.projeto },
        ]);
    });

    it("carrega criada e concluida para a tarefa concluída", async () => {
        const lista = await eventos(id.concluida);
        expect(lista.map((e) => [e.tipo, e.dia, e.autor_codigo])).toEqual([
            ["criada", "2026-10-01", id.ana],
            ["concluida", "2026-10-05", null],
        ]);
    });

    it("apaga dificuldade, teto e a permissão config.dificuldade", async () => {
        const coluna = async (tabela: string, nome: string) =>
            (
                await um("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = $1 AND column_name = $2", [
                    tabela,
                    nome,
                ])
            ).n;
        expect(await coluna("tarefas", "dificuldade")).toBe(0);
        expect(await coluna("cargos", "teto_semanal_horas")).toBe(0);
        expect((await um("SELECT to_regclass('horas_dificuldade') AS t")).t).toBeNull();
        expect((await um("SELECT count(*)::int AS n FROM cargo_permissoes WHERE permissao = 'config.dificuldade'")).n).toBe(0);
        expect((await um("SELECT count(*)::int AS n FROM conjunto_permissoes WHERE permissao = 'config.dificuldade'")).n).toBe(0);
    });

    it("cria as colunas da lixeira", async () => {
        await pool.query("UPDATE tarefas SET excluida_em = now(), excluida_por = $1 WHERE codigo = $2", [id.ana, id.aberta]);
        expect((await um("SELECT excluida_por FROM tarefas WHERE codigo = $1", [id.aberta])).excluida_por).toBe(id.ana);
    });

    it("mantém os CHECK de tarefas, menos o da dificuldade", async () => {
        expect(await checksDeTarefas()).toEqual(checksAntes.filter((c) => c !== "tarefas_dificuldade_valida"));
    });

    it("recusa tipo de evento fora da lista", async () => {
        await expect(
            pool.query("INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo) VALUES ($1, $2, 'x', 'inventado')", [
                id.aberta,
                id.projeto,
            ]),
        ).rejects.toThrow();
    });

    it("o evento sobrevive à tarefa apagada de vez", async () => {
        await pool.query("DELETE FROM tarefas WHERE codigo = $1", [id.concluida]);
        const restantes = (await pool.query("SELECT tarefa_codigo, titulo FROM tarefa_eventos WHERE titulo = 'Feita'")).rows;
        expect(restantes).toEqual([
            { tarefa_codigo: null, titulo: "Feita" },
            { tarefa_codigo: null, titulo: "Feita" },
        ]);
    });
});
