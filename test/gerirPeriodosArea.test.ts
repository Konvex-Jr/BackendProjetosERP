import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import { hoje } from "../source/shared/datas";
import AlterarStatusPessoa from "../source/useCases/pessoas/AlterarStatusPessoa";
import GerirPeriodosArea from "../source/useCases/pessoas/GerirPeriodosArea";
import { criarContexto } from "./fixtures";
import { efetivasDoPapel } from "./papel";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Sessão 37: área e cargo só o atual, mudados no cadastro; `periodos_area` guarda o histórico. */
async function contexto() {
    const base = await criarContexto();
    const areas = base.factory.criarAreaRepository();
    const projetos = await areas.criar(new Area("Projetos", null, true, undefined, true, true));
    const pessoas = await areas.criar(new Area("Pessoas"));
    const antiga = await areas.criar(new Area("Antiga", null, false));
    const cargos = base.factory.criarCargoRepository();
    const presidente = await cargos.criar(new Cargo("Presidente", true, undefined, true, 1));
    const diretor = await cargos.criar(new Cargo("Diretor", true, undefined, true, 2));
    const gerente = await cargos.criar(new Cargo("Gerente", true, undefined, true, 3));
    const assessor = await cargos.criar(new Cargo("Assessor", true, undefined, false, 4));
    const desligado = await cargos.criar(new Cargo("Desligado", false, undefined, false, 4));
    const periodos = base.factory.criarPeriodoAreaRepository();
    const abrir = (codigo: string, area: Area, cargo: Cargo, inicio = dia("2026-02-01")) =>
        periodos.criar(new PeriodoArea(codigo, area, cargo, inicio, null, null));
    const quem = (papel: "presidente" | "diretor" | "gerente") => ({ codigo: `usr-${papel}-x`, ...efetivasDoPapel(papel) });
    const transacao = <T>(fn: (g: GerirPeriodosArea) => Promise<T>) => base.factory.emTransacao((tx) => fn(new GerirPeriodosArea(tx)));
    return {
        ...base,
        projetos,
        pessoas,
        antiga,
        presidente,
        diretor,
        gerente: base.gerente,
        cargoGerente: gerente,
        assessor,
        desligado,
        periodos,
        abrir,
        quem,
        transacao,
    };
}

describe("mudarAreaECargo", () => {
    test("muda o cargo: o aberto termina hoje e outro começa hoje; o histórico fica", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        const novo = await e.transacao((g) =>
            g.mudarAreaECargo(e.membro.codigo, { codigoArea: e.pessoas.codigo, codigoCargo: e.cargoGerente.codigo }, e.quem("diretor")),
        );
        expect(novo).toMatchObject({ area: { nome: "Pessoas" }, cargo: { nome: "Gerente" }, inicio: hoje(), fim: null });
        const todos = await e.periodos.listarDe(e.membro.codigo);
        expect(todos.map((p) => [p.area.nome, p.cargo?.nome, p.inicio, p.fim])).toEqual([
            ["Pessoas", "Gerente", hoje(), null],
            ["Projetos", "Assessor", dia("2026-02-01"), hoje()],
        ]);
    });

    test("duas mudanças no mesmo dia: a segunda atualiza a linha de hoje, sem período vazio", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        await e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoCargo: e.cargoGerente.codigo }, e.quem("diretor")));
        await e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoArea: e.pessoas.codigo }, e.quem("diretor")));
        const todos = await e.periodos.listarDe(e.membro.codigo);
        expect(todos.map((p) => [p.area.nome, p.cargo?.nome, p.fim])).toEqual([
            ["Pessoas", "Gerente", null],
            ["Projetos", "Assessor", hoje()],
        ]);
    });

    test("nada mudou: devolve o aberto, sem gravar", async () => {
        const e = await contexto();
        const aberto = await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        const lido = await e.transacao((g) =>
            g.mudarAreaECargo(e.membro.codigo, { codigoArea: e.projetos.codigo, codigoCargo: e.assessor.codigo }, e.quem("diretor")),
        );
        expect(lido?.codigo).toBe(aberto.codigo);
        expect(await e.periodos.listarDe(e.membro.codigo)).toHaveLength(1);
    });

    test("área ou cargo inexistente ou inativo: 400 AREA_INVALIDA / CARGO_INVALIDO", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        const mudar = (entrada: object) => e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, entrada, e.quem("diretor")));
        await expect(mudar({ codigoArea: "nao-existe" })).rejects.toMatchObject({ codigo: "AREA_INVALIDA", codigoHttp: 400 });
        await expect(mudar({ codigoArea: e.antiga.codigo })).rejects.toMatchObject({ codigo: "AREA_INVALIDA" });
        await expect(mudar({ codigoCargo: "nao-existe" })).rejects.toMatchObject({ codigo: "CARGO_INVALIDO", codigoHttp: 400 });
        await expect(mudar({ codigoCargo: e.desligado.codigo })).rejects.toMatchObject({ codigo: "CARGO_INVALIDO" });
    });

    test("só cargos abaixo do seu: gerente não dá Gerente (403)", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        await expect(
            e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoCargo: e.cargoGerente.codigo }, e.quem("gerente"))),
        ).rejects.toMatchObject({ codigoHttp: 403 });
        // Só a área, com o mesmo cargo: passa.
        await expect(
            e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoArea: e.pessoas.codigo }, e.quem("gerente"))),
        ).resolves.toMatchObject({ area: { nome: "Pessoas" }, cargo: { nome: "Assessor" } });
    });

    test("último presidente não perde o cargo: 400 PRESIDENTE_VAGO", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.presidente);
        await expect(
            e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoCargo: e.diretor.codigo }, e.quem("presidente"))),
        ).rejects.toMatchObject({ codigo: "PRESIDENTE_VAGO" });
    });

    test("quem está fora da EJ: 400 PESSOA_FORA_DA_EJ", async () => {
        const e = await contexto();
        await new AlterarStatusPessoa(e.factory).execute({ codigo: e.membro.codigo, status: StatusPessoa.INATIVO, motivoSaida: "Saiu" });
        await expect(
            e.transacao((g) => g.mudarAreaECargo(e.membro.codigo, { codigoArea: e.pessoas.codigo }, e.quem("diretor"))),
        ).rejects.toMatchObject({ codigo: "PESSOA_FORA_DA_EJ" });
    });
});

describe("saída e volta à EJ", () => {
    test("saída encerra o aberto; volta sem área nem cargo abre Assessor na área obrigatória", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.pessoas, e.cargoGerente, dia("2025-02-01"));
        const saida = await new AlterarStatusPessoa(e.factory).execute({
            codigo: e.membro.codigo,
            status: StatusPessoa.INATIVO,
            motivoSaida: "Saiu",
            dataSaida: dia("2026-03-01"),
        });
        expect(saida.periodosEncerrados).toBe(1);
        await new AlterarStatusPessoa(e.factory).execute({ codigo: e.membro.codigo, status: StatusPessoa.ATIVO }, e.quem("diretor"));
        const [aberto] = await e.periodos.listarAbertosDe([e.membro.codigo]);
        expect(aberto).toMatchObject({ area: { nome: "Projetos" }, cargo: { nome: "Assessor" }, inicio: hoje() });
    });

    test("volta com área e cargo: abre com eles; cargo acima de quem dá: 403 e nada muda", async () => {
        const e = await contexto();
        await new AlterarStatusPessoa(e.factory).execute({ codigo: e.membro.codigo, status: StatusPessoa.INATIVO, motivoSaida: "Saiu" });
        const voltar = (codigoCargo: string, quem: ReturnType<typeof e.quem>) =>
            new AlterarStatusPessoa(e.factory).execute(
                { codigo: e.membro.codigo, status: StatusPessoa.ATIVO, codigoArea: e.pessoas.codigo, codigoCargo },
                quem,
            );
        await expect(voltar(e.cargoGerente.codigo, e.quem("gerente"))).rejects.toMatchObject({ codigoHttp: 403 });
        expect((await e.factory.criarUsuarioRepository().buscarPorCodigo(e.membro.codigo))?.status).toBe(StatusPessoa.INATIVO);
        await voltar(e.cargoGerente.codigo, e.quem("diretor"));
        const [aberto] = await e.periodos.listarAbertosDe([e.membro.codigo]);
        expect(aberto).toMatchObject({ area: { nome: "Pessoas" }, cargo: { nome: "Gerente" } });
    });

    test("volta sem área nem cargo: o Assessor padrão também é cargo dado (quem é Assessor não o dá)", async () => {
        const e = await contexto();
        await new AlterarStatusPessoa(e.factory).execute({ codigo: e.membro.codigo, status: StatusPessoa.INATIVO, motivoSaida: "Saiu" });
        const assessorGestor = { ...e.quem("gerente"), cargo: { codigo: "c-ass", nome: "Assessor", posicao: 4 } };
        await expect(
            new AlterarStatusPessoa(e.factory).execute({ codigo: e.membro.codigo, status: StatusPessoa.ATIVO }, assessorGestor as any),
        ).rejects.toMatchObject({ codigoHttp: 403 });
        expect((await e.factory.criarUsuarioRepository().buscarPorCodigo(e.membro.codigo))?.status).toBe(StatusPessoa.INATIVO);
    });

    test("saída da EJ com data no futuro: 400 SAIDA_NO_FUTURO", async () => {
        const { factory, membro } = await contexto();
        await expect(
            new AlterarStatusPessoa(factory).execute({
                codigo: membro.codigo,
                status: StatusPessoa.INATIVO,
                motivoSaida: "Formou-se",
                dataSaida: new Date(hoje().getTime() + 86_400_000),
            }),
        ).rejects.toMatchObject({ codigo: "SAIDA_NO_FUTURO" });
    });

    test("segundo período aberto: 409 PERIODO_ABERTO_DUPLICADO (um por pessoa)", async () => {
        const e = await contexto();
        await e.abrir(e.membro.codigo, e.projetos, e.assessor);
        await expect(e.abrir(e.membro.codigo, e.pessoas, e.assessor, dia("2026-03-01"))).rejects.toMatchObject({
            codigo: "PERIODO_ABERTO_DUPLICADO",
        });
    });
});
