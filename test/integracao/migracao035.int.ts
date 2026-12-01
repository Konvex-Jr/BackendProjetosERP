/**
 * Migração 035 (sessão 33a: cronograma; fases, pausas, várias dependências, sem prioridade).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 035", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];

    async function projetoComColuna(nome: string) {
        const projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ($1, 'd', '2026-01-01', '2026-12-01', $2) RETURNING codigo`,
                [nome, id.area],
            )
        ).codigo;
        const coluna = (
            await um(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'A fazer', 'entrada', 0, 'cinza') RETURNING codigo",
                [projeto],
            )
        ).codigo;
        return { projeto, coluna };
    }

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("035"), silencio);
        id.area = (await um("INSERT INTO areas (nome) VALUES ('Projetos') RETURNING codigo")).codigo;
        const a = await projetoComColuna("Quadro");
        const b = await projetoComColuna("Outro");
        Object.assign(id, { projeto: a.projeto, coluna: a.coluna, outro: b.projeto, colunaOutro: b.coluna });
        const tarefa = async (titulo: string, depende: string | null) =>
            (
                await um(
                    `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade, depende_de_codigo)
                     VALUES ($1, $2, $3, 'pendente', '2026-11-02', '2026-11-20', 'P1', $4) RETURNING codigo`,
                    [titulo, id.projeto, id.coluna, depende],
                )
            ).codigo;
        id.a = await tarefa("A", null);
        id.b = await tarefa("B", id.a);
        // Migra até o fim antes de qualquer consulta (lição da 32c).
        await aplicarMigracoes(pool, pastaAte("036"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    it("copia a dependência antiga para a tabela nova e apaga a coluna e a prioridade", async () => {
        expect((await pool.query("SELECT tarefa_codigo, depende_de_codigo FROM tarefa_dependencias")).rows).toEqual([
            { tarefa_codigo: id.b, depende_de_codigo: id.a },
        ]);
        const colunas = (
            await pool.query(
                "SELECT column_name FROM information_schema.columns WHERE table_name = 'tarefas' AND column_name IN ('depende_de_codigo', 'prioridade')",
            )
        ).rows;
        expect(colunas).toEqual([]);
        expect((await pool.query("SELECT 1 FROM pg_type WHERE typname = 'prioridade_tarefa'")).rows).toEqual([]);
    });

    it("barra depender de si mesma e apaga o vínculo com a tarefa", async () => {
        await expect(pool.query("INSERT INTO tarefa_dependencias VALUES ($1, $1)", [id.a])).rejects.toThrow();
    });

    it("aceita os tipos novos de evento do histórico e barra os desconhecidos", async () => {
        const evento = (tipo: string) =>
            pool.query("INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo) VALUES ($1, $2, 'A', $3)", [
                id.a,
                id.projeto,
                tipo,
            ]);
        for (const tipo of ["fase", "pronto_quando", "horas", "dependencias", "titulo"]) await evento(tipo);
        await expect(evento("xyz")).rejects.toThrow();
    });

    it("fase só de tarefa do mesmo projeto; nome não vazio e sem repetir no projeto", async () => {
        const fase = (
            await um("INSERT INTO fases_projeto (projeto_codigo, nome, cor, ordem) VALUES ($1, 'Fase 1', 'azul', 0) RETURNING codigo", [
                id.outro,
            ])
        ).codigo;
        await expect(pool.query("UPDATE tarefas SET fase_codigo = $1 WHERE codigo = $2", [fase, id.a])).rejects.toThrow();
        const nossa = (
            await um("INSERT INTO fases_projeto (projeto_codigo, nome, cor, ordem) VALUES ($1, 'Fase 1', 'azul', 0) RETURNING codigo", [
                id.projeto,
            ])
        ).codigo;
        await pool.query("UPDATE tarefas SET fase_codigo = $1 WHERE codigo = $2", [nossa, id.a]);
        await expect(
            pool.query("INSERT INTO fases_projeto (projeto_codigo, nome, cor, ordem) VALUES ($1, 'FASE 1', 'azul', 1)", [id.projeto]),
        ).rejects.toThrow();
        await expect(
            pool.query("INSERT INTO fases_projeto (projeto_codigo, nome, cor, ordem) VALUES ($1, '  ', 'azul', 1)", [id.projeto]),
        ).rejects.toThrow();
    });

    it("horas estimadas maiores que zero; pronto quando até 300", async () => {
        await expect(pool.query("UPDATE tarefas SET horas_estimadas = 0 WHERE codigo = $1", [id.a])).rejects.toThrow();
        await pool.query("UPDATE tarefas SET horas_estimadas = 12.5, pronto_quando = 'Tela aprovada' WHERE codigo = $1", [id.a]);
        expect((await um("SELECT horas_estimadas::text AS h FROM tarefas WHERE codigo = $1", [id.a])).h).toBe("12.5");
        await expect(pool.query("UPDATE tarefas SET pronto_quando = $2 WHERE codigo = $1", [id.a, "x".repeat(301)])).rejects.toThrow();
    });

    it("pausas: tipo feriado ou pausa e fim não antes do início", async () => {
        await pool.query("INSERT INTO pausas_konvex (nome, tipo, inicio, fim) VALUES ('Natal', 'feriado', '2026-12-25', '2026-12-25')");
        await expect(
            pool.query("INSERT INTO pausas_konvex (nome, tipo, inicio, fim) VALUES ('X', 'outro', '2026-12-25', '2026-12-25')"),
        ).rejects.toThrow();
        await expect(
            pool.query("INSERT INTO pausas_konvex (nome, tipo, inicio, fim) VALUES ('X', 'pausa', '2026-12-25', '2026-12-24')"),
        ).rejects.toThrow();
    });

    it("excluir a tarefa leva os vínculos junto", async () => {
        await pool.query("DELETE FROM tarefas WHERE codigo = $1", [id.a]);
        expect((await pool.query("SELECT 1 FROM tarefa_dependencias")).rows).toEqual([]);
    });
});
