/**
 * Data de nascimento e "parabéns visto" (sessão 34a) contra PostgreSQL de verdade: o `editar` grava o nascimento
 * no dia certo e nunca mexe em `parabens_visto_em`, que só o marcarParabensVisto grava.
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";
import Aniversariantes from "../../source/useCases/pessoas/Aniversariantes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("nascimento e parabéns visto contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    test("nascimento vai e volta no mesmo dia; pessoa nova nasce sem os dois campos", async () => {
        const repo = factory.criarUsuarioRepository();
        const ana = (await repo.criar(new Usuario("Ana", "ana@konvexjr.com.br", true, "h")))!;
        expect(await repo.buscarPorCodigo(ana.codigo)).toMatchObject({ nascimento: null, parabensVistoEm: null });

        await repo.editar(ana.copiar({ nascimento: new Date("2001-03-15T00:00:00.000Z") }));
        const lida = (await repo.buscarPorCodigo(ana.codigo))!;
        expect(lida.nascimento?.toISOString()).toBe("2001-03-15T00:00:00.000Z");
        expect((await pool.query("SELECT nascimento::text AS d FROM usuarios WHERE codigo = $1", [ana.codigo])).rows[0].d).toBe(
            "2001-03-15",
        );
        expect((await repo.listar()).find((u) => u.codigo === ana.codigo)?.aniversario).toBe("03-15");
    });

    test("marcarParabensVisto grava o dia; editar com cópia antiga não desfaz", async () => {
        const repo = factory.criarUsuarioRepository();
        const bia = (await repo.criar(new Usuario("Bia", "bia@konvexjr.com.br", true, "h")))!;
        const antiga = (await repo.buscarPorCodigo(bia.codigo))!;
        await repo.marcarParabensVisto(bia.codigo, "2026-12-02");
        expect((await repo.buscarPorCodigo(bia.codigo))!.parabensVistoEm).toBe("2026-12-02");

        await repo.editar(antiga.copiar({ bio: "oi" }));
        expect(await repo.buscarPorCodigo(bia.codigo)).toMatchObject({ bio: "oi", parabensVistoEm: "2026-12-02" });
        await expect(repo.marcarParabensVisto("00000000-0000-4000-8000-000000000000", "2026-12-02")).rejects.toThrow(
            "Usuário não encontrado.",
        );
    });

    test("aniversariantes do dia pelo banco: dia de São Paulo, só quem está na EJ, visto por pessoa e por dia", async () => {
        const repo = factory.criarUsuarioRepository();
        // 02/12 às 22h30 de São Paulo já é 03/12 no relógio UTC do servidor.
        const agora = () => new Date("2026-12-03T01:30:00Z");
        const caio = (await repo.criar(
            new Usuario("Caio", "caio@konvexjr.com.br", true, "h", null, undefined, { nascimento: new Date("2003-12-02T00:00:00.000Z") }),
        ))!;
        await repo.criar(
            new Usuario("Dia", "dia@konvexjr.com.br", true, "h", null, undefined, { nascimento: new Date("2003-12-03T00:00:00.000Z") }),
        );
        await repo.criar(
            new Usuario("Ivo", "ivo@konvexjr.com.br", false, "h", null, undefined, { nascimento: new Date("2003-12-02T00:00:00.000Z") }),
        );

        const caso = new Aniversariantes(factory, agora);
        const antes = await caso.hoje(caio.codigo);
        expect(antes).toMatchObject({ dia: "2026-12-02", visto: false });
        expect(antes.pessoas.map((p) => p.nome)).toEqual(["Caio"]);
        await caso.marcarVisto(caio.codigo);
        expect((await caso.hoje(caio.codigo)).visto).toBe(true);
        // No dia seguinte, quem viu ontem vê de novo.
        const amanha = new Aniversariantes(factory, () => new Date("2026-12-03T12:00:00Z"));
        expect(await amanha.hoje(caio.codigo)).toMatchObject({ dia: "2026-12-03", visto: false });
    });
});
