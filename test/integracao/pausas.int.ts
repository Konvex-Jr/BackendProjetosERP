/**
 * Pausas e feriados da Konvex (sessão 33a) contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import PausaKonvex from "../../source/domain/entity/PausaKonvex";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

descrever("pausas da Konvex contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    it("grava, lê ordenado por início com as datas certas e substitui a lista inteira", async () => {
        const repo = factory.criarPausaRepository();
        await repo.substituir([
            new PausaKonvex("Natal", "feriado", dia("2026-12-25"), dia("2026-12-25")),
            new PausaKonvex("Recesso", "pausa", dia("2026-12-21"), dia("2027-01-02")),
        ]);
        const lidas = await repo.listar();
        expect(lidas.map((p) => p.toJSON())).toEqual([
            expect.objectContaining({ nome: "Recesso", tipo: "pausa", inicio: "2026-12-21", fim: "2027-01-02" }),
            expect.objectContaining({ nome: "Natal", tipo: "feriado", inicio: "2026-12-25", fim: "2026-12-25" }),
        ]);

        await repo.substituir([new PausaKonvex("Só", "feriado", dia("2027-01-01"), dia("2027-01-01"), lidas[0].codigo)]);
        const depois = await repo.listar();
        expect(depois).toHaveLength(1);
        expect(depois[0].codigo).toBe(lidas[0].codigo);
    });
});
