/**
 * Períodos da pessoa nas áreas contra PostgreSQL de verdade (sessão 23a).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import Area from "../../source/domain/entity/Area";
import Cargo from "../../source/domain/entity/Cargo";
import { hoje } from "../../source/shared/datas";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import { ErroValidacao } from "../../source/shared/erros/ErroValidacao";
import { preencherAreasAtuais } from "../../source/useCases/pessoas/areasAtuais";
import ListarUsuarios from "../../source/useCases/pessoas/ListarUsuarios";
import GerirPeriodosArea from "../../source/useCases/pessoas/GerirPeriodosArea";
import { comPapel } from "../papel";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

descrever("períodos nas áreas contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let projetos: Area;
    let marketing: Area;
    let gerente: Cargo;

    async function novaPessoa(nome: string): Promise<Usuario> {
        const pessoa = comPapel(
            new Usuario(nome, `${nome.toLowerCase()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        return pessoa;
    }

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        projetos = await factory.criarAreaRepository().criar(new Area("Projetos"));
        marketing = await factory.criarAreaRepository().criar(new Area("Marketing"));
        gerente = await factory.criarCargoRepository().criar(new Cargo("Gerente de Projetos", true, undefined, true));
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("cargo grava e lê lidera_area", async () => {
        const cargos = factory.criarCargoRepository();
        expect((await cargos.buscarPorCodigo(gerente.codigo))!.lideraArea).toBe(true);
        const assessor = await cargos.criar(new Cargo("Assessor"));
        expect((await cargos.buscarPorCodigo(assessor.codigo))!.lideraArea).toBe(false);
        await cargos.editar(new Cargo("Assessor", true, assessor.codigo, true));
        expect((await cargos.buscarPorCodigo(assessor.codigo))!.lideraArea).toBe(true);
    });

    test("mudar área e cargo (37): fecha hoje e abre hoje numa transação; duas mudanças ao mesmo tempo deixam um aberto só", async () => {
        const rui = await novaPessoa("Rui");
        const assessor = await factory.criarCargoRepository().criar(new Cargo("Assessor da troca", true, undefined, false, 4));
        await factory.criarPeriodoAreaRepository().criar(new PeriodoArea(rui.codigo, projetos, assessor, dia("2026-01-10"), null, null));
        const mudar = (entrada: object) =>
            factory.emTransacao((tx) => new GerirPeriodosArea(tx).mudarAreaECargo(rui.codigo, entrada, null));
        // Aquece o pool: sem isso as transações esperam conectar e não se cruzam.
        await Promise.all([pool.query("SELECT 1"), pool.query("SELECT 1")]);
        await Promise.all([mudar({ codigoCargo: gerente.codigo }), mudar({ codigoArea: marketing.codigo })]);
        const lidos = await factory.criarPeriodoAreaRepository().listarDe(rui.codigo);
        const hojeIso = hoje().toISOString().slice(0, 10);
        expect(lidos.filter((p) => p.aberto)).toHaveLength(1);
        expect(lidos[0]).toMatchObject({ area: { codigo: marketing.codigo }, cargo: { codigo: gerente.codigo } });
        expect(lidos.map((p) => [p.inicio.toISOString().slice(0, 10), p.fim?.toISOString().slice(0, 10) ?? null])).toEqual([
            [hojeIso, null],
            ["2026-01-10", hojeIso],
        ]);
        // Não deixa o Rui nas áreas atuais dos testes seguintes.
        for (const p of lidos) await factory.criarPeriodoAreaRepository().excluir(p.codigo);
    });

    test("cria, lista e edita períodos; a pessoa lida traz as áreas atuais", async () => {
        const ana = await novaPessoa("Ana");
        const repo = factory.criarPeriodoAreaRepository();
        const antigo = await repo.criar(new PeriodoArea(ana.codigo, marketing, null, dia("2025-01-10"), dia("2026-01-10"), ana.codigo));
        const atual = await repo.criar(new PeriodoArea(ana.codigo, projetos, gerente, dia("2026-01-10"), null, null));

        const lidos = await repo.listarDe(ana.codigo);
        // Abertos primeiro, depois por início decrescente.
        expect(lidos.map((p) => p.codigo)).toEqual([atual.codigo, antigo.codigo]);
        expect(lidos[0].cargo?.nome).toBe("Gerente de Projetos");
        expect(lidos[0].cargo?.lideraArea).toBe(true);
        expect(lidos[0].area.nome).toBe("Projetos");
        expect(lidos[1].fim).toEqual(dia("2026-01-10"));
        expect(lidos[1].codigoRegistradoPor).toBe(ana.codigo);

        const editado = lidos[1].copiar({ inicio: dia("2025-02-01"), cargo: gerente });
        await repo.editar(editado);
        const relido = (await repo.buscarPorCodigo(antigo.codigo))!;
        expect(relido.inicio).toEqual(dia("2025-02-01"));
        expect(relido.cargo?.codigo).toBe(gerente.codigo);
        expect(await repo.buscarPorCodigo(crypto.randomUUID())).toBeNull();

        const [preenchida] = await preencherAreasAtuais(factory, [(await factory.criarUsuarioRepository().buscarPorCodigo(ana.codigo))!]);
        expect([preenchida.areaAtual?.nome, preenchida.cargoAtual?.nome]).toEqual(["Projetos", "Gerente de Projetos"]);
        const porArea = await new ListarUsuarios(factory).execute({ codigoArea: projetos.codigo });
        expect(porArea.map((u) => u.codigo)).toEqual([ana.codigo]);
        expect(await new ListarUsuarios(factory).execute({ codigoArea: marketing.codigo })).toEqual([]);

        await repo.excluir(antigo.codigo);
        expect((await repo.listarDe(ana.codigo)).map((p) => p.codigo)).toEqual([atual.codigo]);
    });

    test("duas gravações simultâneas sobrepostas: uma passa, a outra vira PERIODO_SOBREPOSTO", async () => {
        const bia = await novaPessoa("Bia");
        const repo = factory.criarPeriodoAreaRepository();
        const resultados = await Promise.allSettled([
            repo.criar(new PeriodoArea(bia.codigo, projetos, gerente, dia("2026-01-01"), null, null)),
            repo.criar(new PeriodoArea(bia.codigo, projetos, gerente, dia("2026-03-01"), null, null)),
        ]);
        expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const falha = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
        // Sessão 37: o índice de um aberto por pessoa e a exclusão de sobreposição barram a mesma corrida.
        expect(["PERIODO_SOBREPOSTO", "PERIODO_ABERTO_DUPLICADO"]).toContain(falha.reason.codigo);
        if (falha.reason.codigo === "PERIODO_SOBREPOSTO") expect(falha.reason).toBeInstanceOf(ErroValidacao);
        // Outra área, ao mesmo tempo, também não: um aberto por pessoa.
        await expect(repo.criar(new PeriodoArea(bia.codigo, marketing, gerente, dia("2026-01-01"), null, null))).rejects.toMatchObject({
            codigo: "PERIODO_ABERTO_DUPLICADO",
        });
        expect(await repo.listarAbertosDe([bia.codigo])).toHaveLength(1);
    });

    test("encerrarAbertosDe grava o fim, nunca antes de início + 1 dia", async () => {
        const caio = await novaPessoa("Caio");
        const repo = factory.criarPeriodoAreaRepository();
        const p1 = await repo.criar(new PeriodoArea(caio.codigo, projetos, gerente, dia("2026-03-01"), null, null));
        const fechado = await repo.criar(new PeriodoArea(caio.codigo, marketing, null, dia("2025-01-01"), dia("2025-06-01"), null));

        expect(await repo.encerrarAbertosDe(caio.codigo, dia("2026-03-01"))).toBe(1);
        expect((await repo.buscarPorCodigo(p1.codigo))!.fim).toEqual(dia("2026-03-02"));
        expect((await repo.buscarPorCodigo(fechado.codigo))!.fim).toEqual(dia("2025-06-01"));
        expect(await repo.listarAbertosDe([caio.codigo])).toEqual([]);
        expect(await repo.encerrarAbertosDe(caio.codigo, dia("2026-03-01"))).toBe(0);
    });

    describe("participantes de Projetos e período aberto único (sessão 37)", () => {
        let obrigatoria: Area;
        let sub: Area;
        let pessoasArea: Area;
        let assessor: Cargo;
        let gerentePessoas: Cargo;
        let semPermissao: Cargo;
        const repo = () => factory.criarPeriodoAreaRepository();
        const aberto = async (nome: string, area: Area, cargo: Cargo | null, status = "ativo") => {
            const u = await novaPessoa(nome);
            await pool.query("UPDATE usuarios SET status = $2::status_pessoa WHERE codigo = $1", [u.codigo, status]);
            await repo().criar(new PeriodoArea(u.codigo, area, cargo, dia("2026-02-01"), null, null));
            return u;
        };

        beforeAll(async () => {
            // Os testes anteriores deixam períodos abertos; limpa para contar só os desta seção.
            await pool.query("DELETE FROM periodos_area");
            await pool.query("UPDATE areas SET obrigatoria = FALSE");
            await pool.query("UPDATE areas SET obrigatoria = TRUE WHERE codigo = $1", [projetos.codigo]);
            obrigatoria = projetos;
            sub = await factory.criarAreaRepository().criar(new Area("Inovação 37", projetos.codigo));
            pessoasArea = await factory.criarAreaRepository().criar(new Area("Pessoas 37"));
            assessor =
                (await factory.criarCargoRepository().listar()).find((c) => c.nome === "Assessor") ??
                (await factory.criarCargoRepository().criar(new Cargo("Assessor", true, undefined, false, 4)));
            gerentePessoas = await factory.criarCargoRepository().criar(new Cargo("Gerente 37", true, undefined, true, 3));
            semPermissao = await factory
                .criarCargoRepository()
                .criar(new Cargo("Sem participar", true, undefined, false, 4, ["projetos.ver"]));
            await pool.query(
                "INSERT INTO cargo_permissoes (cargo_codigo, permissao) VALUES ($1, 'projetos.participar'), ($2, 'projetos.participar') ON CONFLICT DO NOTHING",
                [assessor.codigo, gerentePessoas.codigo],
            );
            await pool.query(
                "INSERT INTO conjunto_permissoes (conjunto, permissao) VALUES ('trainee', 'projetos.participar'), ('sem_cargo', 'projetos.participar') ON CONFLICT DO NOTHING",
            );
        });

        test("gerente em Pessoas gera um virtual de Assessor em Projetos; Projetos, subárea, sem permissão e inativo, nenhum", async () => {
            const gui = await aberto("Gui37", pessoasArea, gerentePessoas);
            await aberto("Ana37", obrigatoria, gerentePessoas);
            await aberto("Ivo37", sub, assessor);
            await aberto("Sem37", pessoasArea, semPermissao);
            await aberto("Out37", pessoasArea, gerentePessoas, "inativo");
            const lista = await repo().listarParticipantesDeProjetos();
            expect(lista).toHaveLength(1);
            expect(lista[0].codigo).toBe(`virtual:${gui.codigo}`);
            expect(lista[0].codigoUsuario).toBe(gui.codigo);
            expect(lista[0].area.codigo).toBe(obrigatoria.codigo);
            expect(lista[0].area.obrigatoria === true || lista[0].area.nome === "Projetos").toBe(true);
            expect(lista[0].cargo?.codigo).toBe(assessor.codigo);
            expect(lista[0].inicio).toEqual(dia("2026-02-01"));
            expect(lista[0].fim).toBeNull();
        });

        test("trainee em outra área usa o conjunto trainee, mesmo com cargo sem a permissão", async () => {
            const antes = (await repo().listarParticipantesDeProjetos()).length;
            const tre = await aberto("Tre37", pessoasArea, semPermissao, "trainee");
            const depois = await repo().listarParticipantesDeProjetos();
            expect(depois).toHaveLength(antes + 1);
            expect(depois.some((p) => p.codigoUsuario === tre.codigo)).toBe(true);
            await pool.query("DELETE FROM conjunto_permissoes WHERE conjunto = 'trainee' AND permissao = 'projetos.participar'");
            expect(await repo().listarParticipantesDeProjetos()).toHaveLength(antes);
        });

        test("segundo período aberto da mesma pessoa: ErroConflito PERIODO_ABERTO_DUPLICADO", async () => {
            const u = await aberto("Dup37", pessoasArea, gerentePessoas);
            await expect(
                repo().criar(new PeriodoArea(u.codigo, marketing, gerentePessoas, dia("2026-03-01"), null, null)),
            ).rejects.toMatchObject({
                codigo: "PERIODO_ABERTO_DUPLICADO",
            });
        });
    });
});
