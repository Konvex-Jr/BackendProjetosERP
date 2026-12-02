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
import Tarefa from "../../source/domain/entity/Tarefa";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import { excluirDadosDoProjeto } from "../../source/useCases/projetos/excluirDadosDoProjeto";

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
        expect(await repo.contarTarefas(rf[0].codigo)).toEqual({ total: 0, naLixeira: 0 });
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

    test("tarefa grava e lê os requisitos; na lixeira segue ligada; apagar a tarefa e o projeto não falha", async () => {
        const projeto = await novoProjeto();
        const repo = factory.criarRequisitoRepository();
        const [rf1, rf2] = await repo.criarVarios(projeto.codigo, "RF", ["a", "b"]);
        const [rn] = await repo.criarVarios(projeto.codigo, "RN", ["r"]);
        const tarefas = factory.criarTarefaRepository();
        const t = await tarefas.criar(
            new Tarefa(projeto, "T", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], [], undefined, null, null, null, {
                requisitos: [rn.codigo, rf2.codigo],
            }),
        );
        expect((await tarefas.buscarPorCodigo(t.codigo))!.requisitos).toEqual([rf2.codigo, rn.codigo]);
        const lida = (await tarefas.buscarPorCodigo(t.codigo))!;
        await tarefas.editar(lida.comCronograma({ ...lida.cronograma, requisitos: [rf1.codigo] }));
        expect((await tarefas.buscarPorCodigo(t.codigo))!.requisitos).toEqual([rf1.codigo]);
        expect(await repo.contarTarefas(rf1.codigo)).toEqual({ total: 1, naLixeira: 0 });

        await tarefas.moverParaLixeira(t.codigo, null as never, new Date());
        expect(await repo.contarTarefas(rf1.codigo)).toEqual({ total: 1, naLixeira: 1 });
        await tarefas.excluir(t.codigo);
        expect(await repo.contarTarefas(rf1.codigo)).toEqual({ total: 0, naLixeira: 0 });

        const t2 = await tarefas.criar(
            new Tarefa(projeto, "T2", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], [], undefined, null, null, null, {
                requisitos: [rf1.codigo],
            }),
        );
        await excluirDadosDoProjeto(factory, projeto.codigo);
        expect(await tarefas.buscarPorCodigo(t2.codigo)).toBeNull();
        expect(await repo.listarDoProjeto(projeto.codigo)).toEqual([]);
    });

    test("requisito de outro projeto na tarefa: o banco recusa", async () => {
        const projeto = await novoProjeto();
        const outro = await novoProjeto();
        const [r] = await factory.criarRequisitoRepository().criarVarios(outro.codigo, "AC", ["x"]);
        await expect(
            factory.criarTarefaRepository().criar(
                new Tarefa(projeto, "T", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], [], undefined, null, null, null, {
                    requisitos: [r.codigo],
                }),
            ),
        ).rejects.toBeTruthy();
    });
});
