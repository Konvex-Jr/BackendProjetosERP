/**
 * Pedidos de período (sessão 34a) contra PostgreSQL de verdade: os mesmos casos do repositório em memória.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import { casosDoRepositorioDePedidos } from "../pedidoPeriodoCasos";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("pedidos de período contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    /** Limpa o que os casos criam (a ordem respeita as chaves estrangeiras). */
    async function limpar() {
        await pool.query(
            "DELETE FROM avisos; DELETE FROM pedidos_periodo; DELETE FROM periodos_area; DELETE FROM cargos; DELETE FROM areas",
        );
        await pool.query("DELETE FROM usuarios");
    }

    describe("repositório", () => {
        casosDoRepositorioDePedidos(async () => {
            await limpar();
            return new DatabaseRepositoryFactory(conexao);
        });
    });
});
