/**
 * Integração: relatórios da sessão 35a lidos do PostgreSQL (eventos no intervalo, períodos, lideranças).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Area from "../../source/domain/entity/Area";
import Cargo from "../../source/domain/entity/Cargo";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import Projeto from "../../source/domain/entity/Projeto";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import ConsultarRelatorios from "../../source/useCases/relatorios/ConsultarRelatorios";
import { Permissao } from "../../source/shared/seguranca/catalogoPermissoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

descrever("relatórios contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let ana: Usuario;
    let projeto: Projeto;
    const diretor = { codigo: "x", permissoes: [Permissao.RELATORIOS_VER_TODOS] } as any;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        ana = new Usuario("Ana", "ana@teste.com", true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75));
        await factory.criarUsuarioRepository().criar(ana);
        const area = await factory.criarAreaRepository().criar(new Area("Marketing"));
        const cargo = await factory.criarCargoRepository().criar(new Cargo("Assessor rel", true, undefined, false, 4));
        await factory.criarPeriodoAreaRepository().criar(new PeriodoArea(ana.codigo, area, cargo, dia("2026-01-01"), null, null));
        projeto = await factory.criarProjetoRepository().criar(
            new Projeto("Site", "d", dia("2026-09-01"), dia("2026-12-30"), undefined, [ana], crypto.randomUUID()).copiar({
                area,
                lider: ana,
            }),
        );
        const evento = (tipo: string, em: string) =>
            pool.query("INSERT INTO tarefa_eventos (projeto_codigo, titulo, tipo, em) VALUES ($1, 'T', $2, $3)", [
                projeto.codigo,
                tipo,
                em,
            ]);
        await evento("criada", "2026-10-10T12:00:00Z");
        await evento("aprovada", "2026-10-11T12:00:00Z");
        await evento("criada", "2026-11-01T01:00:00Z"); // 31/10 em São Paulo
        await evento("criada", "2026-11-01T12:00:00Z");
        await evento("titulo", "2026-10-12T12:00:00Z");
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("resumo conta os eventos do intervalo pelo dia de São Paulo", async () => {
        const r = await new ConsultarRelatorios(factory).resumo(diretor, { de: dia("2026-10-01"), ate: dia("2026-10-31") });
        expect(r.totais).toMatchObject({ criadas: 2, aprovadas: 1 });
        expect(r.linhas.map((a) => a.nome)).toEqual(["Marketing"]);
    });

    test("contribuição lê períodos, equipe e liderança do banco", async () => {
        const r = await new ConsultarRelatorios(factory).contribuicao(diretor, { de: dia("2026-01-01"), ate: dia("2026-12-31") });
        expect(r.pessoas.find((p) => p.codigo === ana.codigo)).toMatchObject({ projetos: 1, liderou: 1, naEj: true });
    });
});
