import Area from "../../source/domain/entity/Area";
import Cargo from "../../source/domain/entity/Cargo";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import Projeto from "../../source/domain/entity/Projeto";
import Usuario from "../../source/domain/entity/Usuario";
import TipoProjeto from "../../source/domain/enum/TipoProjeto";
import { hoje } from "../../source/shared/datas";
import { PADRAO_DIRETOR, PADRAO_GERENTE, PADRAO_MEMBRO, Permissao } from "../../source/shared/seguranca/catalogoPermissoes";
import { criarContexto, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const P = Permissao;

/**
 * Sessão 37: área e cargo só o atual, no cadastro (POST/PUT /usuarios e volta à EJ). As pessoas daqui têm cargo
 * de verdade (sem papel de teste): permissões e hierarquia saem de `permissoesEfetivas`, como em produção.
 */
describe("Área e cargo no cadastro (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let projetos: Area;
    let pessoas: Area;
    let antiga: Area;
    let diretor: Cargo;
    let gerente: Cargo;
    let assessor: Cargo;
    let dora: Usuario;
    let gil: Usuario;
    let ana: Usuario;

    beforeEach(async () => {
        ctx = await criarContexto();
        const areas = ctx.factory.criarAreaRepository();
        projetos = await areas.criar(new Area("Projetos", null, true, undefined, true, true));
        pessoas = await areas.criar(new Area("Pessoas"));
        antiga = await areas.criar(new Area("Antiga", null, false));
        const cargos = ctx.factory.criarCargoRepository();
        diretor = await cargos.criar(new Cargo("Diretor", true, undefined, true, 2, [...PADRAO_DIRETOR, P.PROJETOS_PARTICIPAR]));
        gerente = await cargos.criar(
            new Cargo("Gerente", true, undefined, true, 3, [...PADRAO_GERENTE, P.TAREFAS_APROVAR, P.PESSOAS_GERIR, P.PROJETOS_PARTICIPAR]),
        );
        assessor = await cargos.criar(new Cargo("Assessor", true, undefined, false, 4, [...PADRAO_MEMBRO, P.PROJETOS_PARTICIPAR]));
        const pessoa = async (nome: string, area: Area, cargo: Cargo) => {
            const u = new Usuario(nome, `${nome.toLowerCase()}@konvex.com.br`, true, "x", ctx.senioridade, `usr-${nome.toLowerCase()}`);
            await ctx.factory.criarUsuarioRepository().criar(u);
            await ctx.factory.criarPeriodoAreaRepository().criar(new PeriodoArea(u.codigo, area, cargo, dia("2026-01-05"), null, null));
            return u;
        };
        dora = await pessoa("Dora", projetos, diretor);
        gil = await pessoa("Gil", pessoas, gerente);
        ana = await pessoa("Ana", projetos, assessor);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const editar = (quem: Usuario, alvo: Usuario, corpo: object) =>
        servidor.chamar("put", `/usuarios/${alvo.codigo}`, { usuario: quem, corpo: { nome: alvo.nome, email: alvo.email, ...corpo } });
    const historico = (u: Usuario) => ctx.factory.criarPeriodoAreaRepository().listarDe(u.codigo);

    it("diretor muda a assessora para Gerente em Pessoas: um aberto desde hoje e o antigo fechado hoje", async () => {
        const r = await editar(dora, ana, { codigoArea: pessoas.codigo, codigoCargo: gerente.codigo });
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({
            areaAtual: { codigo: pessoas.codigo, nome: "Pessoas" },
            cargoAtual: { codigo: gerente.codigo, nome: "Gerente", posicao: 3 },
            cargoExibido: { nome: "Gerente", area: "Pessoas" },
        });
        expect(r.corpo).not.toHaveProperty("areas");
        expect((await historico(ana)).map((p) => [p.area.nome, p.cargo?.nome, p.inicio, p.fim])).toEqual([
            ["Pessoas", "Gerente", hoje(), null],
            ["Projetos", "Assessor", dia("2026-01-05"), hoje()],
        ]);
    });

    it("duas mudanças no mesmo dia: uma linha só para hoje", async () => {
        await editar(dora, ana, { codigoCargo: gerente.codigo });
        await editar(dora, ana, { codigoArea: pessoas.codigo });
        const linhas = await historico(ana);
        expect(linhas).toHaveLength(2);
        expect(linhas[0]).toMatchObject({ area: { nome: "Pessoas" }, cargo: { nome: "Gerente" }, fim: null });
    });

    it("mandar a área e o cargo atuais não grava nada", async () => {
        const r = await editar(dora, ana, { codigoArea: projetos.codigo, codigoCargo: assessor.codigo });
        expect(r.status).toBe(200);
        expect(await historico(ana)).toHaveLength(1);
    });

    it("gerente não dá Gerente (403) nem muda o próprio cargo (403); dá Assessor em outra área", async () => {
        const acima = await editar(gil, ana, { codigoCargo: gerente.codigo });
        expect(acima.status).toBe(403);
        const proprio = await editar(gil, gil, { codigoCargo: assessor.codigo });
        expect(proprio.status).toBe(403);
        const ok = await editar(gil, ana, { codigoArea: pessoas.codigo });
        expect(ok.status).toBe(200);
        expect(ok.corpo.areaAtual.nome).toBe("Pessoas");
    });

    it("área inativa ou inexistente: 400 AREA_INVALIDA; cargo inexistente: 400 CARGO_INVALIDO", async () => {
        expect((await editar(dora, ana, { codigoArea: antiga.codigo })).corpo.codigo).toBe("AREA_INVALIDA");
        expect((await editar(dora, ana, { codigoArea: "nao-existe" })).corpo.codigo).toBe("AREA_INVALIDA");
        const cargo = await editar(dora, ana, { codigoCargo: "nao-existe" });
        expect([cargo.status, cargo.corpo.codigo]).toEqual([400, "CARGO_INVALIDO"]);
        expect(await historico(ana)).toHaveLength(1);
    });

    it("convite: sem área ou sem cargo 400; com os dois, nasce com eles", async () => {
        const base = { nome: "Nina", email: "nina@konvex.com.br", codigoSenioridade: "pleno", curso: "Engenharia Mecânica" };
        const semCargo = await servidor.chamar("post", "/usuarios", { usuario: dora, corpo: { ...base, codigoArea: projetos.codigo } });
        expect([semCargo.status, semCargo.corpo.codigo]).toEqual([400, "CARGO_OBRIGATORIO"]);
        const semArea = await servidor.chamar("post", "/usuarios", { usuario: dora, corpo: { ...base, codigoCargo: assessor.codigo } });
        expect([semArea.status, semArea.corpo.codigo]).toEqual([400, "AREA_OBRIGATORIA"]);
        expect(await ctx.factory.criarUsuarioRepository().buscarPorEmail("nina@konvex.com.br")).toBeNull();
        const acima = await servidor.chamar("post", "/usuarios", {
            usuario: gil,
            corpo: { ...base, codigoArea: pessoas.codigo, codigoCargo: gerente.codigo },
        });
        expect(acima.status).toBe(403);
        const r = await servidor.chamar("post", "/usuarios", {
            usuario: gil,
            corpo: { ...base, codigoArea: pessoas.codigo, codigoCargo: assessor.codigo },
        });
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({ areaAtual: { nome: "Pessoas" }, cargoAtual: { nome: "Assessor" } });
    });

    it("quem volta à EJ sem área nem cargo fica Assessor em Projetos e entra no geral", async () => {
        const geral = new Projeto("Projetos geral", "d", dia("2026-01-01"), dia("2099-12-31"), undefined, [], "geral-projetos", {
            area: projetos,
            tipo: TipoProjeto.INTERNO,
            geralDaArea: true,
        });
        await ctx.factory.criarProjetoRepository().criar(geral);
        const saiu = await servidor.chamar("patch", `/usuarios/${ana.codigo}/status`, {
            usuario: dora,
            corpo: { status: "inativo", motivoSaida: "Formou-se" },
        });
        expect(saiu.status).toBe(200);
        expect(saiu.corpo.usuario.areaAtual).toBeNull();
        const voltou = await servidor.chamar("patch", `/usuarios/${ana.codigo}/status`, { usuario: dora, corpo: { status: "ativo" } });
        expect(voltou.status).toBe(200);
        expect(voltou.corpo.usuario).toMatchObject({ areaAtual: { nome: "Projetos" }, cargoAtual: { nome: "Assessor" } });
        const equipe = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("geral-projetos"))!.membros.map((m) => m.codigo);
        expect(equipe).toContain(ana.codigo);
    });

    it("Gerente de Pessoas age como Assessor no projeto de Projetos: não aprova", async () => {
        await ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto("Site", "d", dataInicio, dataFim, undefined, [ana, gil], "proj-site", { lider: ana, area: projetos }));
        const criada = await servidor.chamar("post", "/tarefas", {
            usuario: ana,
            corpo: {
                codigoProjeto: "proj-site",
                titulo: "Revisar textos",
                dataInicio: "2026-10-12T12:00:00.000Z",
                dataFim: "2026-10-16T12:00:00.000Z",
                codigosResponsaveis: [ana.codigo],
            },
        });
        expect(criada.status).toBe(200);
        const doGil = (await servidor.chamar("get", "/tarefas?codigoProjeto=proj-site", { usuario: gil })).corpo[0];
        expect(doGil.pode.aprovar).toBe(false);
    });

    it("as rotas de períodos saíram: 404", async () => {
        expect((await servidor.chamar("get", `/usuarios/${ana.codigo}/periodos`, { usuario: dora })).status).toBe(404);
        expect((await servidor.chamar("post", `/usuarios/${ana.codigo}/periodos`, { usuario: dora, corpo: {} })).status).toBe(404);
    });
});
