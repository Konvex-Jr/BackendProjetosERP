/**
 * Sugestões do Dash (sessão 29b) contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Sugestao from "../../source/domain/entity/Sugestao";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("sugestões contra PostgreSQL", () => {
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

    test("cria, lista a mais nova primeiro e conta desde um instante", async () => {
        const ana = (
            await pool.query(
                "INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo') RETURNING codigo",
            )
        ).rows[0].codigo;
        const repo = factory.criarSugestaoRepository();
        await repo.criar(new Sugestao(ana, "Ana", "problema", "antiga", "/tarefas", new Date("2026-12-09T12:00:00Z")));
        await repo.criar(new Sugestao(ana, "Ana", "melhoria", "nova", "", new Date("2026-12-10T12:00:00Z")));
        const lista = await repo.listar();
        expect(lista.map((s) => [s.texto, s.tela, s.autorNome, s.usuarioCodigo])).toEqual([
            ["nova", "", "Ana", ana],
            ["antiga", "/tarefas", "Ana", ana],
        ]);
        expect(lista[0].criadaEm).toEqual(new Date("2026-12-10T12:00:00Z"));
        expect(await repo.contarDesde(ana, new Date("2026-12-10T03:00:00Z"))).toBe(1);
        expect(await repo.contarDesde(ana, new Date("2026-12-01T00:00:00Z"))).toBe(2);
    });
});
