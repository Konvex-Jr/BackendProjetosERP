import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import Usuario from "../source/domain/entity/Usuario";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import {
    PADRAO_GERENTE,
    PADRAO_MEMBRO,
    PADRAO_TRAINEE,
    Permissao,
    TODAS_AS_PERMISSOES,
} from "../source/shared/seguranca/catalogoPermissoes";
import { permissoesEfetivas } from "../source/shared/seguranca/permissoesEfetivas";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ordenar = (l: readonly string[]) => [...l].sort();

async function contexto(status: StatusPessoa = StatusPessoa.ATIVO) {
    const f = new MemoryRepositoryFactory();
    const pessoa = (await f
        .criarUsuarioRepository()
        .criar(new Usuario("Ina", "ina@konvex.com.br", true, "h", null, "usr-ina", { status })))!;
    const inovacao = await f.criarAreaRepository().criar(new Area("Inovação"));
    const gerenteInovacao = await f
        .criarCargoRepository()
        .criar(new Cargo("Gerente de inovação", true, "cargo-gi", true, 3, PADRAO_GERENTE));
    const darPeriodo = (cargo: Cargo | null, fim: Date | null = null) =>
        f.criarPeriodoAreaRepository().criar(new PeriodoArea(pessoa.codigo, inovacao, cargo, dia("2026-01-01"), fim, null));
    return { f, pessoa, inovacao, gerenteInovacao, darPeriodo };
}

describe("permissoesEfetivas (sessão 31a)", () => {
    test("sem período: conjunto sem_cargo e cargo nulo", async () => {
        const { f, pessoa } = await contexto();
        const efetivas = await permissoesEfetivas(pessoa, f);
        expect(ordenar(efetivas.permissoes)).toEqual(ordenar(PADRAO_MEMBRO));
        expect(efetivas.cargo).toBeNull();
    });

    test("período aberto com cargo: permissões do cargo e área do período", async () => {
        const { f, pessoa, inovacao, gerenteInovacao, darPeriodo } = await contexto();
        await darPeriodo(gerenteInovacao);
        const efetivas = await permissoesEfetivas(pessoa, f);
        expect(ordenar(efetivas.permissoes)).toEqual(ordenar(PADRAO_GERENTE));
        expect(efetivas.cargo).toEqual({ codigo: "cargo-gi", nome: "Gerente de inovação", posicao: 3, codigoArea: inovacao.codigo });
    });

    test("mudança no cargo vale na leitura seguinte", async () => {
        const { f, pessoa, gerenteInovacao, darPeriodo } = await contexto();
        await darPeriodo(gerenteInovacao);
        const semRelatorios = PADRAO_GERENTE.filter((p) => p !== Permissao.ESTRATEGIA_VER);
        await f.criarCargoRepository().editar(new Cargo("Gerente de inovação", true, "cargo-gi", true, 3, semRelatorios));
        expect((await permissoesEfetivas(pessoa, f)).permissoes).not.toContain(Permissao.ESTRATEGIA_VER);
    });

    test("trainee com cargo recebe o conjunto trainee", async () => {
        const { f, pessoa, gerenteInovacao, darPeriodo } = await contexto(StatusPessoa.TRAINEE);
        await darPeriodo(gerenteInovacao);
        const efetivas = await permissoesEfetivas(pessoa, f);
        expect(ordenar(efetivas.permissoes)).toEqual(ordenar(PADRAO_TRAINEE));
    });

    test("fora da EJ: nada", async () => {
        const { f, pessoa, gerenteInovacao, darPeriodo } = await contexto(StatusPessoa.INATIVO);
        await darPeriodo(gerenteInovacao);
        expect(await permissoesEfetivas(pessoa, f)).toEqual({ permissoes: [], cargo: null, cargoEmProjetos: null, cargoExibido: null });
    });

    test("cargo de presidente pode tudo, mesmo com a lista gravada vazia", async () => {
        const { f, pessoa, darPeriodo } = await contexto();
        const presidente = await f.criarCargoRepository().criar(new Cargo("Presidente", true, "cargo-pres", true, 1, []));
        await darPeriodo(presidente);
        expect(ordenar((await permissoesEfetivas(pessoa, f)).permissoes)).toEqual(ordenar(TODAS_AS_PERMISSOES));
    });

    test("período encerrado não conta", async () => {
        const { f, pessoa, gerenteInovacao, darPeriodo } = await contexto();
        await darPeriodo(gerenteInovacao, dia("2026-02-01"));
        const efetivas = await permissoesEfetivas(pessoa, f);
        expect(efetivas.cargo).toBeNull();
        expect(ordenar(efetivas.permissoes)).toEqual(ordenar(PADRAO_MEMBRO));
    });

    describe("área e cargo únicos (sessão 37)", () => {
        async function montar(comParticipar: boolean, areaDaPessoa: "pessoas" | "projetos") {
            const { f, pessoa } = await contexto();
            const projetos = await f.criarAreaRepository().criar(new Area("Projetos", null, true, "area-proj", true, true));
            const pessoas = await f.criarAreaRepository().criar(new Area("Pessoas", null, true, "area-pes"));
            const base = PADRAO_GERENTE.filter((p) => p !== Permissao.PROJETOS_PARTICIPAR);
            const gerente = await f
                .criarCargoRepository()
                .criar(new Cargo("Gerente", true, "cargo-g", false, 3, comParticipar ? [...base, Permissao.PROJETOS_PARTICIPAR] : base));
            await f.criarCargoRepository().criar(new Cargo("Assessor", true, "cargo-a", false, 4, PADRAO_MEMBRO));
            const area = areaDaPessoa === "pessoas" ? pessoas : projetos;
            await f.criarPeriodoAreaRepository().criar(new PeriodoArea(pessoa.codigo, area, gerente, dia("2026-01-01"), null, null));
            return { efetivas: await permissoesEfetivas(pessoa, f), projetos };
        }

        test("gerente de Pessoas com participar: Assessor em Projetos, sem aprovar", async () => {
            const { efetivas, projetos } = await montar(true, "pessoas");
            expect(efetivas.cargo?.posicao).toBe(3);
            expect(efetivas.cargoEmProjetos).toEqual({ codigo: "cargo-a", nome: "Assessor", posicao: 4, codigoArea: projetos.codigo });
            expect(efetivas.permissoes).not.toContain(Permissao.TAREFAS_APROVAR);
            expect(efetivas.cargoExibido).toEqual({ nome: "Gerente", area: "Pessoas" });
        });

        test("gerente de Pessoas sem participar: nada em Projetos", async () => {
            const { efetivas } = await montar(false, "pessoas");
            expect(efetivas.cargoEmProjetos).toBeNull();
        });

        test("gerente em Projetos: cargo em Projetos é o Gerente", async () => {
            const { efetivas } = await montar(true, "projetos");
            expect(efetivas.cargoEmProjetos?.codigo).toBe("cargo-g");
            expect(efetivas.permissoes).toContain(Permissao.TAREFAS_APROVAR);
        });
    });
});
