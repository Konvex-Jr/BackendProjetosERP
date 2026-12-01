/**
 * Integração das fases do cronograma contra PostgreSQL de verdade (sessão 33a).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Projeto from "../../source/domain/entity/Projeto";
import FaseProjeto from "../../source/domain/entity/FaseProjeto";
import GerirFasesProjeto from "../../source/useCases/projetos/GerirFasesProjeto";
import { ErroNaoEncontrado } from "../../source/shared/erros/ErroNaoEncontrado";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const inicio = new Date("2026-10-12T00:00:00.000Z");
const fim = new Date("2026-10-30T00:00:00.000Z");

descrever("fases do cronograma contra PostgreSQL", () => {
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

    test("trocar os nomes A e B entre duas fases numa gravação só", async () => {
        const projeto = await novoProjeto();
        const fases = factory.criarFaseProjetoRepository();
        const a = new FaseProjeto("A", null, "azul", 0);
        const b = new FaseProjeto("B", "Entrega", "verde", 1);
        await fases.substituir(projeto.codigo, [a, b]);
        await fases.substituir(projeto.codigo, [
            new FaseProjeto("B", "Entrega", "verde", 0, a.codigo),
            new FaseProjeto("A", null, "azul", 1, b.codigo),
        ]);
        expect((await fases.listarDoProjeto(projeto.codigo)).map((f) => [f.codigo, f.nome, f.ordem])).toEqual([
            [a.codigo, "B", 0],
            [b.codigo, "A", 1],
        ]);
    });

    test("fases atuais diferentes das esperadas (criada ou excluída no meio): 409 CRONOGRAMA_MUDOU e nada muda", async () => {
        const projeto = await novoProjeto();
        const fases = factory.criarFaseProjetoRepository();
        const a = new FaseProjeto("A", null, "azul", 0);
        const b = new FaseProjeto("B", null, "verde", 1);
        await fases.substituir(projeto.codigo, [a, b]);
        await expect(
            fases.substituir(projeto.codigo, [new FaseProjeto("A2", null, "azul", 0, a.codigo)], [a.codigo]),
        ).rejects.toMatchObject({
            codigo: "CRONOGRAMA_MUDOU",
        });
        expect((await fases.listarDoProjeto(projeto.codigo)).map((f) => f.nome)).toEqual(["A", "B"]);
    });

    test("código de fase de outro projeto: 409 CRONOGRAMA_MUDOU e nada muda", async () => {
        const um = await novoProjeto();
        const outro = await novoProjeto();
        const fases = factory.criarFaseProjetoRepository();
        const dele = new FaseProjeto("Dele", null, "azul", 0);
        const nossa = new FaseProjeto("Nossa", null, "azul", 0);
        await fases.substituir(outro.codigo, [dele]);
        await fases.substituir(um.codigo, [nossa]);
        await expect(fases.substituir(um.codigo, [nossa, new FaseProjeto("Dele", null, "azul", 1, dele.codigo)])).rejects.toMatchObject({
            codigo: "CRONOGRAMA_MUDOU",
        });
        expect((await fases.listarDoProjeto(um.codigo)).map((f) => f.nome)).toEqual(["Nossa"]);
        expect((await fases.listarDoProjeto(outro.codigo)).map((f) => f.nome)).toEqual(["Dele"]);
    });

    test("projeto que não existe: 404; o caso de uso recusa nome repetido antes do banco", async () => {
        await expect(factory.criarFaseProjetoRepository().substituir(crypto.randomUUID(), [])).rejects.toBeInstanceOf(ErroNaoEncontrado);
        const projeto = await novoProjeto();
        await expect(
            new GerirFasesProjeto(factory).execute({
                codigoProjeto: projeto.codigo,
                fases: [
                    { nome: "Agenda", cor: "azul" },
                    { nome: "agenda", cor: "verde" },
                ],
            }),
        ).rejects.toMatchObject({ codigo: "FASE_NOME_REPETIDO" });
    });
});
