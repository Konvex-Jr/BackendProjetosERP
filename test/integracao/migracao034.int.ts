/**
 * Migração 034 (sessão 32c: fila de e-mails, interruptor do perfil, limite de sobrecarga, rotinas diárias).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 034", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const fila = (tipo: string, dia: string | null) =>
        pool.query("INSERT INTO emails_pendentes (usuario_codigo, tipo, tarefa_codigo, dia_prazo) VALUES ($1, $2, $3, $4)", [
            id.ana,
            tipo,
            id.tarefa,
            dia,
        ]);

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("034"), silencio);
        const area = (await um("INSERT INTO areas (nome) VALUES ('Projetos') RETURNING codigo")).codigo;
        id.ana = (
            await um(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo', '2025-03-01') RETURNING codigo`,
            )
        ).codigo;
        const projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ('Quadro', 'd', '2026-01-01', '2026-12-01', $1) RETURNING codigo`,
                [area],
            )
        ).codigo;
        const coluna = (
            await um(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'A fazer', 'entrada', 0, 'cinza') RETURNING codigo",
                [projeto],
            )
        ).codigo;
        id.tarefa = (
            await um(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade, criada_por_codigo)
                 VALUES ('T', $1, $2, 'pendente', '2026-11-02', '2026-11-20', 'P3', $3) RETURNING codigo`,
                [projeto, coluna, id.ana],
            )
        ).codigo;
        await aplicarMigracoes(pool, pastaAte("035"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    it("liga os e-mails de quem já existia", async () => {
        expect((await um("SELECT avisos_email FROM usuarios WHERE codigo = $1", [id.ana])).avisos_email).toBe(true);
    });

    it("guarda um e-mail de prazo só uma vez por tarefa, pessoa e dia", async () => {
        await fila("tarefa_vence_amanha", "2026-11-20");
        await expect(fila("tarefa_vence_amanha", "2026-11-20")).rejects.toThrow();
        await fila("tarefa_vence_amanha", "2026-11-21");
    });

    it("aceita vários e-mails de evento (sem dia de prazo)", async () => {
        await fila("tarefa_recebida", null);
        await fila("tarefa_recebida", null);
        await expect(fila("outro", null)).rejects.toThrow();
    });

    it("começa com o limite de sobrecarga 8 e barra fora de 1 a 99", async () => {
        expect((await pool.query("SELECT id, limite_sobrecarga FROM config_avisos")).rows).toEqual([{ id: 1, limite_sobrecarga: 8 }]);
        await expect(pool.query("UPDATE config_avisos SET limite_sobrecarga = 0")).rejects.toThrow();
        await expect(pool.query("UPDATE config_avisos SET limite_sobrecarga = 100")).rejects.toThrow();
        await expect(pool.query("INSERT INTO config_avisos (id) VALUES (2)")).rejects.toThrow();
    });

    it("cria a tabela das rotinas diárias", async () => {
        await pool.query("INSERT INTO rotinas_execucao (nome, dia) VALUES ('prazos', '2026-11-29')");
        expect((await um("SELECT to_char(dia, 'YYYY-MM-DD') AS dia FROM rotinas_execucao")).dia).toBe("2026-11-29");
    });
});
