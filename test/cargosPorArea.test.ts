/**
 * Sessão 32a: um cargo por área, cargo em Projetos manda em projetos e tarefas, área Projetos obrigatória,
 * cargo que aparece e acesso ao projeto geral só pela área (spec 2026-11-27-tarefas-32a-design.md, seção 7).
 */
import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import Projeto from "../source/domain/entity/Projeto";
import { comEquipeDaArea } from "../source/domain/entity/ProjetoGeral";
import Usuario from "../source/domain/entity/Usuario";
import SenioridadeUsuario from "../source/domain/entity/SenioridadeUsuario";
import TipoProjeto from "../source/domain/enum/TipoProjeto";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import { PADRAO_DIRETOR, PADRAO_GERENTE, PADRAO_MEMBRO, Permissao } from "../source/shared/seguranca/catalogoPermissoes";
import { cargoExibido, permissoesEfetivas } from "../source/shared/seguranca/permissoesEfetivas";
import { acessoAoProjeto } from "../source/shared/seguranca/visibilidadeProjetos";
import { UsuarioAutenticado } from "../source/shared/seguranca/permissoes";
import CriarUsuario from "../source/useCases/pessoas/CriarUsuario";
import GerirPeriodosArea from "../source/useCases/pessoas/GerirPeriodosArea";
import SalvarArea from "../source/useCases/config/SalvarArea";
import { preencherAreasAtuais } from "../source/useCases/pessoas/areasAtuais";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const P = Permissao;

async function estrutura() {
    const factory = new MemoryRepositoryFactory();
    const areas = factory.criarAreaRepository();
    const presidencia = await areas.criar(new Area("Presidência Executiva"));
    const projetos = await areas.criar(new Area("Projetos", null, true, undefined, true, true));
    const inovacao = await areas.criar(new Area("Inovação", projetos.codigo));
    const pessoas = await areas.criar(new Area("Pessoas"));
    const gif = await areas.criar(new Area("Gestão Interna e Financeiro"));
    const marketing = await areas.criar(new Area("Marketing"));
    const cargos = factory.criarCargoRepository();
    const presidente = await cargos.criar(new Cargo("Presidente", true, undefined, false, 20, 1, PADRAO_DIRETOR));
    const diretor = await cargos.criar(new Cargo("Diretor", true, undefined, true, 20, 2, PADRAO_DIRETOR));
    const gerente = await cargos.criar(new Cargo("Gerente", true, undefined, true, 20, 3, [...PADRAO_GERENTE, P.TAREFAS_APROVAR]));
    const assessor = await cargos.criar(new Cargo("Assessor", true, undefined, false, 10, 4, PADRAO_MEMBRO));
    const senioridade = new SenioridadeUsuario("pleno", "Pleno", 75);
    const pessoa = async (nome: string) =>
        (await factory.criarUsuarioRepository().criar(new Usuario(nome, `${nome.toLowerCase()}@konvex.com.br`, true, "h", senioridade)))!;
    const periodo = (u: Usuario, area: Area, cargo: Cargo | null, fim: Date | null = null) =>
        factory.criarPeriodoAreaRepository().criar(new PeriodoArea(u.codigo, area, cargo, dia("2026-02-01"), fim, null));
    return { factory, presidencia, projetos, inovacao, pessoas, gif, marketing, presidente, diretor, gerente, assessor, pessoa, periodo };
}

describe("permissões pelo cargo de cada área", () => {
    test("Diretor de GIF + Assessor em Projetos: assessor nos projetos, diretor no resto", async () => {
        const e = await estrutura();
        const dora = await e.pessoa("Dora");
        await e.periodo(dora, e.gif, e.diretor);
        await e.periodo(dora, e.projetos, e.assessor);
        const r = await permissoesEfetivas(dora, e.factory);
        expect(r.cargo).toMatchObject({ nome: "Diretor", posicao: 2, codigoArea: e.gif.codigo });
        expect(r.cargoEmProjetos).toMatchObject({ nome: "Assessor", posicao: 4, codigoArea: e.projetos.codigo });
        expect(r.permissoes).not.toContain(P.PROJETOS_ABRIR_TODOS);
        expect(r.permissoes).not.toContain(P.TAREFAS_APROVAR);
        expect(r.permissoes).not.toContain(P.TAREFAS_GERIR_TODAS);
        expect(r.permissoes).toContain(P.PROJETOS_VER);
        expect(r.permissoes).toContain(P.CONFIGURACOES_VER);
        expect(r.permissoes).toContain(P.PESSOAS_GERIR);
    });

    test("Gerente em Inovação: cargo em Projetos é o de Inovação e aprova", async () => {
        const e = await estrutura();
        const gina = await e.pessoa("Gina");
        await e.periodo(gina, e.inovacao, e.gerente);
        const r = await permissoesEfetivas(gina, e.factory);
        expect(r.cargoEmProjetos).toMatchObject({ nome: "Gerente", codigoArea: e.inovacao.codigo });
        expect(r.permissoes).toContain(P.TAREFAS_APROVAR);
        expect(r.permissoes).toContain(P.PROJETOS_ABRIR_DA_AREA);
    });

    test("Presidente pode tudo, mesmo sendo Assessor em Projetos", async () => {
        const e = await estrutura();
        const pres = await e.pessoa("Pres");
        await e.periodo(pres, e.presidencia, e.presidente);
        await e.periodo(pres, e.projetos, e.assessor);
        const r = await permissoesEfetivas(pres, e.factory);
        expect(r.permissoes).toContain(P.PROJETOS_ABRIR_TODOS);
        expect(r.permissoes).toContain(P.TAREFAS_GERIR_TODAS);
    });

    test("cargo que aparece: gestão em qualquer área; senão assessor de outra área; senão Assessor · Projetos", () => {
        const e = { a: (nome: string, pai: string | null = null) => new Area(nome, pai) };
        const projetos = e.a("Projetos");
        const pessoasA = e.a("Pessoas");
        const mkt = e.a("Marketing");
        const presid = e.a("Presidência Executiva");
        const gerente = new Cargo("Gerente", true, undefined, true, 20, 3);
        const assessor = new Cargo("Assessor", true, undefined, false, 10, 4);
        const presidente = new Cargo("Presidente", true, undefined, false, 20, 1);
        const p = (area: Area, cargo: Cargo | null) => new PeriodoArea("u", area, cargo, dia("2026-01-01"), null, null);
        const areas = [projetos, pessoasA, mkt, presid];
        const comObrigatoria = [new Area("Projetos", null, true, projetos.codigo, true, true), pessoasA, mkt, presid];
        expect(cargoExibido([p(projetos, assessor), p(pessoasA, gerente)], comObrigatoria)).toEqual({ nome: "Gerente", area: "Pessoas" });
        expect(cargoExibido([p(projetos, assessor), p(mkt, assessor)], comObrigatoria)).toEqual({ nome: "Assessor", area: "Marketing" });
        expect(cargoExibido([p(projetos, assessor)], comObrigatoria)).toEqual({ nome: "Assessor", area: "Projetos" });
        expect(cargoExibido([p(presid, presidente), p(projetos, assessor)], areas)).toEqual({
            nome: "Presidente",
            area: "Presidência Executiva",
        });
        expect(cargoExibido([], areas)).toBeNull();
    });
});

describe("cargo que aparece na lista de pessoas", () => {
    test("preencherAreasAtuais devolve cargoExibido de cada pessoa", async () => {
        const e = await estrutura();
        const gil = await e.pessoa("Gil");
        const ana = await e.pessoa("Ana");
        await e.periodo(gil, e.pessoas, e.gerente);
        await e.periodo(gil, e.projetos, e.assessor);
        await e.periodo(ana, e.projetos, e.assessor);
        const [g, a] = await preencherAreasAtuais(e.factory, [gil, ana]);
        expect(g.toJSON().cargoExibido).toEqual({ nome: "Gerente", area: "Pessoas" });
        expect(a.toJSON().cargoExibido).toEqual({ nome: "Assessor", area: "Projetos" });
    });
});

describe("um cargo por área", () => {
    test("Gerente em Pessoas e Assessor em Projetos ao mesmo tempo: passa", async () => {
        const e = await estrutura();
        const gil = await e.pessoa("Gil");
        const gerir = new GerirPeriodosArea(e.factory);
        await gerir.criar(
            gil.codigo,
            { codigoArea: e.pessoas.codigo, codigoCargo: e.gerente.codigo, inicio: dia("2026-02-01") },
            gil.codigo,
        );
        await expect(
            gerir.criar(
                gil.codigo,
                { codigoArea: e.projetos.codigo, codigoCargo: e.assessor.codigo, inicio: dia("2026-02-01") },
                gil.codigo,
            ),
        ).resolves.toBeDefined();
    });

    test("dois períodos na mesma área ao mesmo tempo: 400 PERIODO_SOBREPOSTO", async () => {
        const e = await estrutura();
        const gil = await e.pessoa("Gil");
        const gerir = new GerirPeriodosArea(e.factory);
        await gerir.criar(
            gil.codigo,
            { codigoArea: e.marketing.codigo, codigoCargo: e.gerente.codigo, inicio: dia("2026-02-01") },
            gil.codigo,
        );
        await expect(
            gerir.criar(
                gil.codigo,
                { codigoArea: e.marketing.codigo, codigoCargo: e.assessor.codigo, inicio: dia("2026-03-01") },
                gil.codigo,
            ),
        ).rejects.toMatchObject({ codigo: "PERIODO_SOBREPOSTO" });
    });
});

describe("área Projetos obrigatória", () => {
    test("pessoa nova ganha período de Assessor em Projetos desde a entrada", async () => {
        const e = await estrutura();
        const { usuario: nova } = await new CriarUsuario(e.factory).execute({
            nome: "Nina",
            email: "nina@konvex.com.br",
            senioridade: { codigo: "pleno" },
            curso: "Engenharia Mecânica",
            dataEntrada: dia("2026-03-02"),
        } as any);
        const periodos = await e.factory.criarPeriodoAreaRepository().listarDe(nova.codigo);
        expect(periodos.map((p) => [p.area.nome, p.cargo?.nome, p.inicio, p.fim])).toEqual([
            ["Projetos", "Assessor", dia("2026-03-02"), null],
        ]);
    });

    test("encerrar ou excluir o único período na árvore de Projetos de quem está na EJ: 400 PERIODO_AREA_OBRIGATORIA", async () => {
        const e = await estrutura();
        const ana = await e.pessoa("Ana");
        const noProjetos = await e.periodo(ana, e.projetos, e.assessor);
        const gerir = new GerirPeriodosArea(e.factory);
        await expect(
            gerir.editar(ana.codigo, noProjetos.codigo, {
                codigoArea: e.projetos.codigo,
                codigoCargo: e.assessor.codigo,
                inicio: dia("2026-02-01"),
                fim: dia("2026-05-01"),
            }),
        ).rejects.toMatchObject({ codigo: "PERIODO_AREA_OBRIGATORIA", codigoHttp: 400 });
        await expect(gerir.excluir(ana.codigo, noProjetos.codigo)).rejects.toMatchObject({ codigo: "PERIODO_AREA_OBRIGATORIA" });
        // Com período aberto em Inovação (subárea), pode encerrar o de Projetos.
        await e.periodo(ana, e.inovacao, e.assessor);
        await expect(gerir.excluir(ana.codigo, noProjetos.codigo)).resolves.toBeUndefined();
    });
});

describe("área obrigatória fixa", () => {
    test("desativar Projetos ou pô-la abaixo de outra área: 400 AREA_OBRIGATORIA_FIXA; renomear passa", async () => {
        const e = await estrutura();
        const salvar = new SalvarArea(e.factory);
        await expect(salvar.execute({ codigo: e.projetos.codigo, nome: "Projetos", ativa: false })).rejects.toMatchObject({
            codigo: "AREA_OBRIGATORIA_FIXA",
            codigoHttp: 400,
        });
        await expect(
            salvar.execute({ codigo: e.projetos.codigo, nome: "Projetos", codigoAreaPai: e.presidencia.codigo }),
        ).rejects.toMatchObject({ codigo: "AREA_OBRIGATORIA_FIXA" });
        const renomeada = await salvar.execute({ codigo: e.projetos.codigo, nome: "Projetos e Inovação", temGeral: false });
        expect(renomeada.obrigatoria).toBe(true);
    });
});

describe("projeto geral pela área", () => {
    test("função na equipe do geral = nome do cargo do período", async () => {
        const e = await estrutura();
        const ana = await e.pessoa("Ana");
        const bia = await e.pessoa("Bia");
        const geral = new Projeto("Projetos geral", "d", dia("2026-01-01"), dia("2099-12-31"), undefined, [], undefined, {
            area: e.projetos,
            tipo: TipoProjeto.INTERNO,
            geralDaArea: true,
        });
        const periodos = [
            new PeriodoArea(ana.codigo, e.projetos, e.assessor, dia("2026-02-01"), null, null),
            new PeriodoArea(bia.codigo, e.projetos, null, dia("2026-02-01"), null, null),
        ];
        const montado = comEquipeDaArea(
            geral,
            periodos,
            new Map([
                [ana.codigo, ana],
                [bia.codigo, bia],
            ]),
            [],
        );
        expect(montado.participacoes.map((p) => [p.usuario.nome, p.funcao])).toEqual([
            ["Ana", "Assessor"],
            ["Bia", null],
        ]);
    });

    test("geral abre só para quem tem período na área, quem lidera e quem abre todos", () => {
        const ana = { codigo: "ana", permissoes: PADRAO_MEMBRO } as UsuarioAutenticado;
        const dir = { codigo: "dir", permissoes: PADRAO_DIRETOR } as UsuarioAutenticado;
        const geral = {
            geralDaArea: true,
            area: { codigo: "area-mkt" },
            participacoes: [{ usuario: { codigo: "mara" }, dataSaida: null }],
            lideresDaArea: ["gina"],
        } as any;
        expect(acessoAoProjeto(ana, geral)).toBe("cartao");
        expect(acessoAoProjeto({ codigo: "mara", permissoes: PADRAO_MEMBRO } as UsuarioAutenticado, geral)).toBe("completo");
        expect(acessoAoProjeto({ codigo: "gina", permissoes: PADRAO_MEMBRO } as UsuarioAutenticado, geral)).toBe("completo");
        expect(acessoAoProjeto(dir, geral)).toBe("completo");
    });
});
