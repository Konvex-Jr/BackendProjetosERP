/**
 * Estado da reunião no Google Agenda (sessão 34b) contra PostgreSQL de verdade: o `google_estado` vai e
 * volta pelo repositório, só `definirGoogleEstado` o muda e o `editar` nunca o zera.
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Reuniao from "../../source/domain/entity/Reuniao";
import Usuario from "../../source/domain/entity/Usuario";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("google_estado das reuniões contra PostgreSQL", () => {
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

    test("padrão nunca; definirGoogleEstado grava; editar com cópia antiga não regrava", async () => {
        const factory = new DatabaseRepositoryFactory(conexao);
        const ana = (await factory.criarUsuarioRepository().criar(new Usuario("Ana", "ana@konvexjr.com.br", true, "h")))!;
        const repo = factory.criarReuniaoRepository();
        const criada = await repo.criar(
            new Reuniao({
                titulo: "Alinhamento",
                data: new Date("2026-12-10T00:00:00Z"),
                hora: "23:30",
                criadoPor: { codigo: ana.codigo, nome: "Ana" },
                participantes: [{ codigo: ana.codigo, nome: "Ana", email: ana.email }],
            }),
        );
        expect(criada.googleEstado).toBe("nunca");

        const antiga = (await repo.buscarPorCodigo(criada.codigo))!;
        await repo.definirGoogleEstado(criada.codigo, "em_dia");
        expect((await repo.buscarPorCodigo(criada.codigo))!.googleEstado).toBe("em_dia");

        const editada = await repo.editar(antiga.com({ titulo: "Outro" }));
        expect([editada.titulo, editada.googleEstado]).toEqual(["Outro", "em_dia"]);

        await repo.definirGoogleEstado(criada.codigo, "pendente");
        const lidas = await repo.listarDaPessoa(ana.codigo, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z"));
        expect(lidas.map((r) => r.googleEstado)).toEqual(["pendente"]);

        // Criar com estado já definido também grava a coluna.
        const outra = await repo.criar(
            new Reuniao({
                titulo: "Já gravada",
                data: new Date("2026-12-11T00:00:00Z"),
                hora: "10:00",
                criadoPor: { codigo: ana.codigo, nome: "Ana" },
                googleEstado: "em_dia",
            }),
        );
        expect(outra.googleEstado).toBe("em_dia");

        // Código que não é UUID não quebra.
        await expect(repo.definirGoogleEstado("nao-existe", "em_dia")).resolves.toBeUndefined();
    });
});
