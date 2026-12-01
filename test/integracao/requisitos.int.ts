/**
 * Integração dos requisitos do projeto contra PostgreSQL de verdade (sessão 33b).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Projeto from "../../source/domain/entity/Projeto";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const inicio = new Date("2026-10-12T00:00:00.000Z");
const fim = new Date("2026-10-30T00:00:00.000Z");

descrever("requisitos do projeto contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;

    const novoProjeto = () =>
        factory.criarProjetoRepository().criar(new Projeto("Projeto", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("numera por tipo, lista em ordem, edita e libera o número do maior excluído", async () => {
        const projeto = await novoProjeto();
        const repo = factory.criarRequisitoRepository();
        await repo.criarVarios(projeto.codigo, "AC", ["aceite"]);
        const rf = await repo.criarVarios(projeto.codigo, "RF", ["a", "b"]);
        await repo.criarVarios(projeto.codigo, "RNF", ["rápido"]);
        expect((await repo.listarDoProjeto(projeto.codigo)).map((r) => r.rotulo)).toEqual(["RF01", "RF02", "RNF01", "AC01"]);
        expect((await repo.editarTexto(rf[0].codigo, " novo ")).texto).toBe("novo");
        expect((await repo.buscarPorCodigo(rf[0].codigo))!.texto).toBe("novo");
        await repo.excluir(rf[1].codigo);
        expect((await repo.criarVarios(projeto.codigo, "RF", ["c"]))[0].rotulo).toBe("RF02");
        expect(await repo.contarTarefas(rf[0].codigo)).toBe(0);
    });

    test("dois lotes ao mesmo tempo no mesmo projeto não repetem número", async () => {
        const projeto = await novoProjeto();
        const repo = factory.criarRequisitoRepository();
        await Promise.all([repo.criarVarios(projeto.codigo, "RN", ["a", "b", "c"]), repo.criarVarios(projeto.codigo, "RN", ["d", "e"])]);
        expect((await repo.listarDoProjeto(projeto.codigo)).map((r) => r.numero)).toEqual([1, 2, 3, 4, 5]);
    });

    test("lote com um texto inválido não grava nenhum", async () => {
        const projeto = await novoProjeto();
        const repo = factory.criarRequisitoRepository();
        await expect(repo.criarVarios(projeto.codigo, "RF", ["ok", "  "])).rejects.toMatchObject({ codigo: "REQUISITO_TEXTO_INVALIDO" });
        expect(await repo.listarDoProjeto(projeto.codigo)).toEqual([]);
    });
});
