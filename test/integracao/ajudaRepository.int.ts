/**
 * Ajuda do Dash e sugestões (sessão 29b) contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("ajuda do Dash contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    const pessoa = async (email: string) =>
        (
            await pool.query(
                "INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('P', $1, true, 'h', 'ativo') RETURNING codigo",
                [email],
            )
        ).rows[0].codigo as string;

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

    test("marca sem repetir, lista em ordem, limpa só a pessoa", async () => {
        const repo = factory.criarAjudaRepository();
        const ana = await pessoa("ana@x.com");
        const bia = await pessoa("bia@x.com");
        await repo.marcarVista(ana, "passeio:tarefas");
        await repo.marcarVista(ana, "boas-vindas");
        await repo.marcarVista(ana, "boas-vindas");
        await repo.marcarVista(bia, "boas-vindas");
        expect(await repo.listarVistas(ana)).toEqual(["boas-vindas", "passeio:tarefas"]);
        await repo.limparVistas(ana);
        expect(await repo.listarVistas(ana)).toEqual([]);
        expect(await repo.listarVistas(bia)).toEqual(["boas-vindas"]);
    });
});
