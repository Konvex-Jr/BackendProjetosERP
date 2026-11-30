/**
 * Interruptor de avisos por e-mail (sessão 32c) contra PostgreSQL de verdade: só definirAvisosEmail grava a
 * coluna; o `editar` (PUT /usuarios) nunca a muda nem a zera.
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("avisosEmail do usuário contra PostgreSQL", () => {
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

    test("padrão true; definirAvisosEmail grava; editar com cópia antiga não regrava", async () => {
        const repo = new DatabaseRepositoryFactory(conexao).criarUsuarioRepository();
        const criado = (await repo.criar(new Usuario("Ana", "ana@konvexjr.com.br", true, "h")))!;
        expect((await repo.buscarPorCodigo(criado.codigo))!.avisosEmail).toBe(true);

        const antiga = (await repo.buscarPorCodigo(criado.codigo))!;
        await repo.definirAvisosEmail(criado.codigo, false);
        expect((await repo.buscarPorCodigo(criado.codigo))!.avisosEmail).toBe(false);

        await repo.editar(antiga.copiar({ bio: "oi" }));
        const depois = (await repo.buscarPorCodigo(criado.codigo))!;
        expect(depois.bio).toBe("oi");
        expect(depois.avisosEmail).toBe(false);

        await expect(repo.definirAvisosEmail("00000000-0000-4000-8000-000000000000", true)).rejects.toThrow("Usuário não encontrado.");
    });
});
