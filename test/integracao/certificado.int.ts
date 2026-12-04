/**
 * Integração: certificado com assinatura eletrônica (sessão 36; migração 040) contra o PostgreSQL.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { hash } from "bcrypt";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Cargo from "../../source/domain/entity/Cargo";
import Area from "../../source/domain/entity/Area";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import Projeto from "../../source/domain/entity/Projeto";
import Participacao from "../../source/domain/entity/Participacao";
import Tarefa from "../../source/domain/entity/Tarefa";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import StatusProjeto from "../../source/domain/enum/StatusProjeto";
import AlternarStatusProjeto from "../../source/useCases/projetos/AlternarStatusProjeto";
import GerirCertificados from "../../source/useCases/certificados/GerirCertificados";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

descrever("certificado contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let ana: Usuario;
    let edu: Usuario;
    let paula: Usuario;
    let projeto: Projeto;
    const presidente = () => ({ codigo: paula.codigo, permissoes: [], cargo: { codigo: "x", nome: "Presidente", posicao: 1 } }) as any;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        const sen = new SenioridadeUsuario("pleno", "Pleno", 75);
        ana = new Usuario("Ana", "ana@teste.com", true, "hash", sen);
        edu = new Usuario("Edu", "edu@teste.com", true, "hash", sen);
        paula = new Usuario("Paula", "paula@teste.com", true, await hash("Senha@forte1", 4), sen);
        for (const u of [ana, edu, paula]) await factory.criarUsuarioRepository().criar(u);
        const cargoPresidente = await factory.criarCargoRepository().criar(new Cargo("Presidente", true, undefined, true, 1));
        const area = await factory.criarAreaRepository().criar(new Area("Marketing"));
        await factory
            .criarPeriodoAreaRepository()
            .criar(new PeriodoArea(paula.codigo, area, cargoPresidente, dia("2026-01-01"), null, null));
        projeto = await factory
            .criarProjetoRepository()
            .criar(
                new Projeto(
                    "Site",
                    "d",
                    dia("2026-03-01"),
                    dia("2026-04-30"),
                    StatusProjeto.EM_EXECUCAO,
                    [
                        new Participacao(ana, { dataEntrada: dia("2026-03-01") }),
                        new Participacao(edu, { dataEntrada: dia("2026-03-01"), dataSaida: dia("2026-03-31") }),
                    ],
                    crypto.randomUUID(),
                    { area },
                ),
            );
        for (const [titulo, horas] of [
            ["Layout", 1.5],
            ["Textos", 2],
        ] as const)
            await factory.criarTarefaRepository().criar(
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
        await factory.criarConfigCertificadoRepository().salvar({ orientadorNome: "Prof. Rui", orientadorEmail: "rui@uni.br" });
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("040: config de linha única ida e volta", async () => {
        expect(await factory.criarConfigCertificadoRepository().obter()).toEqual({
            orientadorNome: "Prof. Rui",
            orientadorEmail: "rui@uni.br",
        });
    });

    test("concluir cria um lote só (índice único) e o presidente é achado pelo cargo", async () => {
        expect(await factory.criarPeriodoAreaRepository().buscarPresidente()).toBe(paula.codigo);
        await new AlternarStatusProjeto(factory).execute(projeto.codigo, StatusProjeto.CONCLUIDO);
        const lote = await factory.criarLoteCertificadoRepository().buscarAtivoDoProjeto(projeto.codigo);
        expect(lote?.situacao).toBe("aguardando_presidente");
        expect(await factory.criarLoteCertificadoRepository().criar(projeto.codigo, "Site")).toBeNull();
        const aviso = await pool.query("SELECT tipo, lote_codigo FROM avisos WHERE usuario_codigo = $1", [paula.codigo]);
        expect(aviso.rows).toEqual([{ tipo: "certificados_para_assinar", lote_codigo: lote!.codigo }]);
    });

    test("assinar congela horas decimais como número e ex-membro com o período dele", async () => {
        const lote = (await factory.criarLoteCertificadoRepository().buscarAtivoDoProjeto(projeto.codigo))!;
        const r = await new GerirCertificados(factory).assinarComoPresidente(lote.codigo, "Senha@forte1", presidente(), "10.0.0.1");
        expect(r.situacao).toBe("aguardando_orientador");
        const certs = await factory.criarLoteCertificadoRepository().listarCertificadosDoLote(lote.codigo);
        expect(certs.map((c) => [c.pessoa, c.horas, c.inicio, c.fim])).toEqual([
            ["Ana", 3.5, "2026-03-01", "2026-04-10"],
            ["Edu", 3.5, "2026-03-01", "2026-03-31"],
        ]);
        expect(certs[0].destaques).toEqual(["Textos", "Layout"]);
        const salvo = (await factory.criarLoteCertificadoRepository().buscar(lote.codigo))!;
        expect(salvo.presidente?.ip).toBe("10.0.0.1");
        expect(salvo.tokenHash).toMatch(/^[0-9a-f]{64}$/);
        // Reabrir com o lote lido antes da assinatura não apaga a assinatura.
        expect(await factory.criarLoteCertificadoRepository().cancelarSeAguardaPresidente(lote.codigo)).toBe(false);
        expect((await factory.criarLoteCertificadoRepository().buscar(lote.codigo))!.situacao).toBe("aguardando_orientador");
    });

    test("lote de projeto excluído continua; certificado valida", async () => {
        const lote = (await factory.criarLoteCertificadoRepository().buscarAtivoDoProjeto(projeto.codigo))!;
        const cert = (await factory.criarLoteCertificadoRepository().listarCertificadosDoLote(lote.codigo))[0];
        await pool.query("UPDATE lotes_certificado SET situacao = 'assinado', orientador_em = now() WHERE codigo = $1", [lote.codigo]);
        expect((await new GerirCertificados(factory).validar(cert.validacao)).pessoa).toBe("Ana");
        await pool.query("DELETE FROM projetos WHERE codigo = $1", [projeto.codigo]);
        expect((await factory.criarLoteCertificadoRepository().listarCertificadosDoUsuario(ana.codigo)).map((c) => c.projeto)).toEqual([
            "Site",
        ]);
        expect((await new GerirCertificados(factory).listarMeus({ codigo: ana.codigo } as any))[0]).toMatchObject({
            situacao: "disponivel",
            codigoProjeto: null,
        });
    });
});
