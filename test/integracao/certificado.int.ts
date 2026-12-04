/**
 * Integração: certificado por projeto (sessão 36; migração 040) contra o PostgreSQL.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Area from "../../source/domain/entity/Area";
import Projeto from "../../source/domain/entity/Projeto";
import Participacao from "../../source/domain/entity/Participacao";
import Tarefa from "../../source/domain/entity/Tarefa";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import StatusProjeto from "../../source/domain/enum/StatusProjeto";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import EmitirCertificado from "../../source/useCases/projetos/EmitirCertificado";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

descrever("certificado contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let ana: Usuario;
    let edu: Usuario;
    let projeto: Projeto;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        const sen = new SenioridadeUsuario("pleno", "Pleno", 75);
        ana = new Usuario("Ana", "ana@teste.com", true, "hash", sen);
        edu = new Usuario("Edu", "edu@teste.com", true, "hash", sen);
        await factory.criarUsuarioRepository().criar(ana);
        await factory.criarUsuarioRepository().criar(edu);
        const area = await factory.criarAreaRepository().criar(new Area("Marketing"));
        projeto = await factory
            .criarProjetoRepository()
            .criar(
                new Projeto(
                    "Site",
                    "d",
                    dia("2026-03-01"),
                    dia("2026-04-30"),
                    StatusProjeto.CONCLUIDO,
                    [
                        new Participacao(ana, { dataEntrada: dia("2026-03-01") }),
                        new Participacao(edu, { dataEntrada: dia("2026-03-01"), dataSaida: dia("2026-03-31") }),
                    ],
                    crypto.randomUUID(),
                    { area },
                ),
            );
        const tarefa = (titulo: string, horas: number) =>
            factory.criarTarefaRepository().criar(
                new Tarefa(
                    projeto,
                    titulo,
                    dia("2026-03-05"),
                    dia("2026-04-20"),
                    StatusTarefa.CONCLUIDA,
                    null,
                    dia("2026-04-10"),
                    [],
                    [ana, edu],
                    [],
                    undefined,
                    null,
                    null,
                    null,
                    {
                        horasEstimadas: horas,
                    },
                ),
            );
        await tarefa("Layout", 1.5);
        await tarefa("Textos", 2);
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("040: linha única com nomes vazios; salvar e ler de volta", async () => {
        const repo = factory.criarConfigCertificadoRepository();
        expect(await repo.obter()).toEqual({ presidenteNome: "", orientadorNome: "" });
        await repo.salvar({ presidenteNome: "Ana Presidente", orientadorNome: "Prof. Rui" });
        expect(await repo.obter()).toEqual({ presidenteNome: "Ana Presidente", orientadorNome: "Prof. Rui" });
        expect((await pool.query("SELECT count(*)::int AS n FROM config_certificado")).rows[0].n).toBe(1);
    });

    test("horas decimais do banco somam como número", async () => {
        const d = await new EmitirCertificado(factory).obter(projeto.codigo, { codigo: ana.codigo, permissoes: [] } as any);
        expect(d.horas).toBe(3.5);
        expect(d.destaques).toEqual(["Textos", "Layout"]);
    });

    test("ex-membro aparece na lista com o período dele", async () => {
        const lista = await new EmitirCertificado(factory).listar({ codigo: edu.codigo, permissoes: [] } as any);
        expect(lista).toEqual([
            expect.objectContaining({ codigoProjeto: projeto.codigo, inicio: "2026-03-01", fim: "2026-03-31", horas: 3.5 }),
        ]);
    });

    test("código que não é UUID: erro 22P02, que o ExpressHttp responde como 404", async () => {
        await expect(
            new EmitirCertificado(factory).obter("nao-e-uuid", { codigo: ana.codigo, permissoes: [] } as any),
        ).rejects.toMatchObject({
            code: "22P02",
        });
    });
});
