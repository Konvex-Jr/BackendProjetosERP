/**
 * Integração: corrigir as datas de uma passagem pela equipe grava no PostgreSQL (sessão 33a).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Projeto from "../../source/domain/entity/Projeto";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import { EditarDatasParticipacao, EncerrarParticipacao } from "../../source/useCases/projetos/Equipe";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

descrever("datas da equipe contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;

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

    test("entrada e saída corrigidas ficam gravadas", async () => {
        const pessoa = new Usuario("Rita", "rita@teste.com", true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75));
        await factory.criarUsuarioRepository().criar(pessoa);
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Projeto", "Descrição", dia("2026-10-12"), dia("2026-10-30"), undefined, [pessoa], crypto.randomUUID()));
        const codigo = projeto.participacoes[0].codigo;

        await new EditarDatasParticipacao(factory).execute({
            codigoProjeto: projeto.codigo,
            codigoParticipacao: codigo,
            dataEntrada: dia("2026-10-01"),
        });
        let lida = (await factory.criarProjetoRepository().buscarPorCodigo(projeto.codigo))!.participacoes[0];
        expect(lida.dataEntrada.toISOString()).toBe("2026-10-01T00:00:00.000Z");

        await new EncerrarParticipacao(factory).execute({
            codigoProjeto: projeto.codigo,
            codigoParticipacao: codigo,
            dataSaida: dia("2026-10-20"),
        });
        await new EditarDatasParticipacao(factory).execute({
            codigoProjeto: projeto.codigo,
            codigoParticipacao: codigo,
            dataEntrada: dia("2026-10-02"),
            dataSaida: dia("2026-10-15"),
        });
        lida = (await factory.criarProjetoRepository().buscarPorCodigo(projeto.codigo))!.participacoes[0];
        expect([lida.dataEntrada.toISOString(), lida.dataSaida!.toISOString()]).toEqual([
            "2026-10-02T00:00:00.000Z",
            "2026-10-15T00:00:00.000Z",
        ]);
    });
});
