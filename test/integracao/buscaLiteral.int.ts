/**
 * Teste de invasão de 18/12/2026: `%` e `_` digitados na busca de pessoas viravam curingas do LIKE
 * ("%" devolvia todo mundo). Contra PostgreSQL de verdade, porque o repositório em memória já compara o texto.
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("busca de pessoas procura o texto como foi digitado", () => {
    let pool: Pool;
    let conexao: PgConexao;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    test("% e _ não são curingas; o texto comum segue achando", async () => {
        const repo = new DatabaseRepositoryFactory(conexao).criarUsuarioRepository();
        await repo.criar(new Usuario("Ana Souza", "ana@konvexjr.com.br", true, "h"));
        await repo.criar(new Usuario("Bruno 100% Lima", "bruno@konvexjr.com.br", true, "h"));
        await repo.criar(new Usuario("Caio_Silva", "caio@konvexjr.com.br", true, "h"));
        const nomes = async (busca: string) => (await repo.listar({ busca })).map((u) => u.nome).sort();

        expect(await nomes("souza")).toEqual(["Ana Souza"]);
        expect(await nomes("%")).toEqual(["Bruno 100% Lima"]);
        expect(await nomes("_")).toEqual(["Caio_Silva"]);
        expect(await nomes("a%a")).toEqual([]);
        expect(await nomes("an_")).toEqual([]);
        expect(await nomes("\\")).toEqual([]);
    });
});
