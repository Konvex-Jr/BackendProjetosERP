import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea, { sobrepoe, validarNovoPeriodo } from "../source/domain/entity/PeriodoArea";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import SalvarCargo from "../source/useCases/config/SalvarCargo";
import Usuario from "../source/domain/entity/Usuario";
import { Permissao } from "../source/shared/seguranca/catalogoPermissoes";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import { hoje } from "../source/shared/datas";
import { efetivasDoPapel } from "./papel";

const PRESIDENTE_TESTE = { codigo: "usr-presidente", ...efetivasDoPapel("presidente") };

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const aMais = (dias: number) => new Date(hoje().getTime() + dias * 86_400_000);

const ativa = new Area("Projetos");
const outra = new Area("Marketing");
const ativo = { status: StatusPessoa.ATIVO, dataSaida: null };
const alumni = { status: StatusPessoa.INATIVO, dataSaida: dia("2026-06-01") };

function periodo(area: Area, inicio: string, fim: string | null, cargo: Cargo | null = null, codigo?: string) {
    return new PeriodoArea("u1", area, cargo, dia(inicio), fim ? dia(fim) : null, null, codigo);
}

function codigoDoErro(fn: () => void): string | undefined {
    try {
        fn();
    } catch (e: any) {
        return e.codigo;
    }
    return undefined;
}

describe("PeriodoArea", () => {
    it("recusa início no futuro", () => {
        expect(codigoDoErro(() => new PeriodoArea("u1", ativa, null, aMais(1), null, null))).toBe("INICIO_NO_FUTURO");
    });
    it("recusa fim no futuro", () => {
        expect(codigoDoErro(() => new PeriodoArea("u1", ativa, null, dia("2026-01-01"), aMais(1), null))).toBe("FIM_NO_FUTURO");
    });
    it("recusa fim igual ao início", () => {
        expect(codigoDoErro(() => periodo(ativa, "2026-03-01", "2026-03-01"))).toBe("FIM_NAO_DEPOIS_DO_INICIO");
    });
    it("aberto e copiar", () => {
        const p = periodo(ativa, "2026-03-01", null);
        expect(p.aberto).toBe(true);
        const c = p.copiar({ fim: dia("2026-04-01") });
        expect(c.aberto).toBe(false);
        expect(c.codigo).toBe(p.codigo);
    });
});

describe("sobrepoe (semiaberto, nulo = infinito)", () => {
    const a = { inicio: dia("2026-03-01"), fim: dia("2026-06-01") };
    it("troca no mesmo dia não sobrepõe", () => {
        expect(sobrepoe(a, { inicio: dia("2026-06-01"), fim: null })).toBe(false);
    });
    it("contido sobrepõe", () => {
        expect(sobrepoe(a, { inicio: dia("2026-05-15"), fim: dia("2026-05-20") })).toBe(true);
    });
    it("fechado que termina antes do outro começar não sobrepõe", () => {
        expect(sobrepoe({ inicio: dia("2026-01-01"), fim: dia("2026-02-01") }, { inicio: dia("2026-03-01"), fim: dia("2026-04-01") })).toBe(
            false,
        );
    });
    it("aberto contra fechado que começa depois sobrepõe", () => {
        expect(sobrepoe({ inicio: dia("2026-01-01"), fim: null }, { inicio: dia("2026-03-01"), fim: dia("2026-04-01") })).toBe(true);
    });
    it("aberto com aberto sobrepõe", () => {
        expect(sobrepoe({ inicio: dia("2026-01-01"), fim: null }, { inicio: dia("2026-02-01"), fim: null })).toBe(true);
    });
});

describe("validarNovoPeriodo", () => {
    it("sobreposto na mesma área", () => {
        const outroPeriodo = periodo(ativa, "2026-01-01", null);
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null), [outroPeriodo], null, ativo))).toBe(
            "PERIODO_SOBREPOSTO",
        );
    });
    it("área diferente é ok", () => {
        const outroPeriodo = periodo(outra, "2026-01-01", null);
        expect(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null), [outroPeriodo], null, ativo)).not.toThrow();
    });
    it("editar sem mudar datas ignora o próprio", () => {
        const p = periodo(ativa, "2026-03-01", null, null, "p1");
        expect(() => validarNovoPeriodo(p, [p], p, ativo)).not.toThrow();
    });
    it("área inativa nova", () => {
        const inativa = new Area("Velha", null, false);
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(inativa, "2026-03-01", null), [], null, ativo))).toBe("AREA_INATIVA");
    });
    it("mesma área inativa do anterior, mudando só o fim, é ok", () => {
        const inativa = new Area("Velha", null, false);
        const anterior = periodo(inativa, "2026-03-01", null, null, "p1");
        const novo = anterior.copiar({ fim: dia("2026-04-01") });
        expect(() => validarNovoPeriodo(novo, [anterior], anterior, ativo)).not.toThrow();
    });
    it("cargo inativo novo", () => {
        const cargo = new Cargo("Velho", false);
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null, cargo), [], null, ativo))).toBe("CARGO_INATIVO");
    });
    it("aberto com pessoa alumni", () => {
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null), [], null, alumni))).toBe("PESSOA_FORA_DA_EJ");
    });
    it("fechado com fim depois da saída", () => {
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", "2026-07-01"), [], null, alumni))).toBe(
            "FIM_DEPOIS_DA_SAIDA",
        );
    });
    it("fechado antes da saída, para alumni, é ok", () => {
        expect(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", "2026-05-01"), [], null, alumni)).not.toThrow();
    });
});

describe("validarNovoPeriodo: um cargo por área (sessão 32a)", () => {
    const diretor = new Cargo("Diretor");
    const assessor = new Cargo("Assessor");

    it("cargo sobreposto a outro cargo em outra área é ok", () => {
        const outro = periodo(outra, "2026-01-01", null, diretor);
        expect(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null, assessor), [outro], null, ativo)).not.toThrow();
    });
    it("dois sem cargo é ok", () => {
        const outro = periodo(outra, "2026-01-01", null);
        expect(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null), [outro], null, ativo)).not.toThrow();
    });
    it("na mesma área, sobreposto: PERIODO_SOBREPOSTO", () => {
        const outro = periodo(ativa, "2026-01-01", null, diretor);
        expect(codigoDoErro(() => validarNovoPeriodo(periodo(ativa, "2026-03-01", null, assessor), [outro], null, ativo))).toBe(
            "PERIODO_SOBREPOSTO",
        );
    });
});

describe("Cargo.lideraArea", () => {
    it("padrão false", () => expect(new Cargo("Diretor").lideraArea).toBe(false));
    it("true quando passado", () => expect(new Cargo("Diretor", true, undefined, true).lideraArea).toBe(true));
});

describe("SalvarCargo e lideraArea", () => {
    it("criar grava lideraArea e a memória guarda", async () => {
        const factory = new MemoryRepositoryFactory();
        const criado = await new SalvarCargo(factory).execute({ nome: "Líder", lideraArea: true, quem: PRESIDENTE_TESTE });
        expect((await factory.criarCargoRepository().buscarPorCodigo(criado.codigo))?.lideraArea).toBe(true);
    });
    it("editar sem lideraArea mantém o valor atual", async () => {
        const factory = new MemoryRepositoryFactory();
        const criado = await new SalvarCargo(factory).execute({ nome: "Líder", lideraArea: true, quem: PRESIDENTE_TESTE });
        const editado = await new SalvarCargo(factory).execute({ codigo: criado.codigo, nome: "Líder 2", quem: PRESIDENTE_TESTE });
        expect(editado.lideraArea).toBe(true);
        expect((await factory.criarCargoRepository().buscarPorCodigo(criado.codigo))?.lideraArea).toBe(true);
    });
    it("editar com lideraArea false desliga", async () => {
        const factory = new MemoryRepositoryFactory();
        const criado = await new SalvarCargo(factory).execute({ nome: "Líder", lideraArea: true, quem: PRESIDENTE_TESTE });
        const editado = await new SalvarCargo(factory).execute({
            codigo: criado.codigo,
            nome: "Líder",
            lideraArea: false,
            quem: PRESIDENTE_TESTE,
        });
        expect(editado.lideraArea).toBe(false);
    });
});

describe("listarParticipantesDeProjetos (sessão 37, memória)", () => {
    async function cenario() {
        const f = new MemoryRepositoryFactory();
        const areas = f.criarAreaRepository();
        const projetos = await areas.criar(new Area("Projetos", null, true, undefined, true, true));
        const inovacao = await areas.criar(new Area("Inovação", projetos.codigo));
        const pessoas = await areas.criar(new Area("Pessoas"));
        const cargos = f.criarCargoRepository();
        const assessor = await cargos.criar(new Cargo("Assessor", true, undefined, false, 4));
        const gerente = await cargos.criar(new Cargo("Gerente", true, undefined, true, 3));
        const semParticipar = await cargos.criar(new Cargo("Sem participar", true, undefined, false, 4, [Permissao.PROJETOS_VER] as never));
        const periodos = f.criarPeriodoAreaRepository();
        const pessoa = async (nome: string, area: Area, cargo: Cargo | null, status = StatusPessoa.ATIVO) => {
            const u = new Usuario(nome, `${nome}@t.com`, true, "h", null, undefined, { status });
            await f.criarUsuarioRepository().criar(u);
            await periodos.criar(new PeriodoArea(u.codigo, area, cargo, dia("2026-02-01"), null, null));
            return u;
        };
        return { f, projetos, inovacao, pessoas, assessor, gerente, semParticipar, pessoa, periodos };
    }

    it("gerente em Pessoas vira Assessor virtual em Projetos, com o início do período real", async () => {
        const c = await cenario();
        const u = await c.pessoa("gui", c.pessoas, c.gerente);
        const lista = await c.periodos.listarParticipantesDeProjetos();
        expect(lista).toHaveLength(1);
        expect(lista[0].codigo).toBe(`virtual:${u.codigo}`);
        expect(lista[0].codigoUsuario).toBe(u.codigo);
        expect(lista[0].area.codigo).toBe(c.projetos.codigo);
        expect(lista[0].cargo?.codigo).toBe(c.assessor.codigo);
        expect(lista[0].inicio).toEqual(dia("2026-02-01"));
        expect(lista[0].fim).toBeNull();
        expect(lista[0].codigoRegistradoPor).toBeNull();
    });

    it("quem já está em Projetos ou numa subárea não ganha período virtual", async () => {
        const c = await cenario();
        await c.pessoa("ana", c.projetos, c.gerente);
        await c.pessoa("ivo", c.inovacao, c.assessor);
        expect(await c.periodos.listarParticipantesDeProjetos()).toEqual([]);
    });

    it("cargo sem a permissão, inativo e sem Assessor ou área obrigatória não participam", async () => {
        const c = await cenario();
        await c.pessoa("sem", c.pessoas, c.semParticipar);
        await c.pessoa("out", c.pessoas, c.gerente, StatusPessoa.INATIVO);
        expect(await c.periodos.listarParticipantesDeProjetos()).toEqual([]);
    });

    it("trainee usa o conjunto trainee; sem cargo, o sem_cargo", async () => {
        const c = await cenario();
        const t = await c.pessoa("tre", c.pessoas, null, StatusPessoa.TRAINEE);
        const s = await c.pessoa("sc", c.pessoas, null);
        expect((await c.periodos.listarParticipantesDeProjetos()).map((p) => p.codigoUsuario).sort()).toEqual([t.codigo, s.codigo].sort());
        await c.f.criarPermissoesRepository().gravarConjunto("trainee", [Permissao.PROJETOS_VER]);
        expect((await c.periodos.listarParticipantesDeProjetos()).map((p) => p.codigoUsuario)).toEqual([s.codigo]);
    });

    it("segundo período aberto da mesma pessoa lança PERIODO_ABERTO_DUPLICADO (409)", async () => {
        const c = await cenario();
        const u = await c.pessoa("dup", c.pessoas, c.gerente);
        await expect(c.periodos.criar(new PeriodoArea(u.codigo, c.projetos, null, dia("2026-03-01"), null, null))).rejects.toMatchObject({
            codigo: "PERIODO_ABERTO_DUPLICADO",
        });
    });
});
