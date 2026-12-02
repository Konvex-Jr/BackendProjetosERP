import Area from "../../source/domain/entity/Area";
import Cargo from "../../source/domain/entity/Cargo";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import Usuario from "../../source/domain/entity/Usuario";
import { hoje } from "../../source/shared/datas";
import { PADRAO_MEMBRO } from "../../source/shared/seguranca/catalogoPermissoes";
import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { Papel, comPapel, darCargo } from "../papel";

const UM_DIA = 86_400_000;
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Sessão 34a: a própria pessoa pede a inclusão de um período passado; quem gere o cadastro dela aprova ou recusa. */
describe("Pedidos de período (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let area: Area;
    let outraArea: Area;
    let assessor: Cargo;
    let cargoDiretor: Cargo;
    let outro: Usuario;
    let presidente: Usuario;

    const nova = async (nome: string, codigo: string, papel: Papel) => {
        const pessoa = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo), papel);
        await ctx.factory.criarUsuarioRepository().criar(pessoa);
        return pessoa;
    };
    const base = (u: Usuario) => `/usuarios/${u.codigo}/pedidos-periodo`;
    const corpo = (extra: Record<string, unknown> = {}) => ({ codigoArea: area.codigo, inicio: "2025-03-01", fim: "2025-09-01", ...extra });
    const pedir = (extra: Record<string, unknown> = {}, quem: Usuario = ctx.membro, de: Usuario = quem) =>
        servidor.chamar("post", base(de), { usuario: quem, corpo: corpo(extra) });
    const listar = (de: Usuario, quem: Usuario) => servidor.chamar("get", base(de), { usuario: quem });
    const aprovar = (de: Usuario, pedido: string, quem: Usuario) =>
        servidor.chamar("post", `${base(de)}/${pedido}/aprovar`, { usuario: quem, corpo: {} });
    const recusar = (de: Usuario, pedido: string, quem: Usuario, motivo?: unknown) =>
        servidor.chamar("post", `${base(de)}/${pedido}/recusar`, { usuario: quem, corpo: { motivo } });
    const cancelar = (de: Usuario, pedido: string, quem: Usuario) => servidor.chamar("delete", `${base(de)}/${pedido}`, { usuario: quem });
    const periodos = async (de: Usuario) => (await servidor.chamar("get", `/usuarios/${de.codigo}/periodos`, { usuario: de })).corpo;
    const avisos = async (quem: Usuario) => (await servidor.chamar("get", "/avisos", { usuario: quem })).corpo;
    const paraAprovar = async (quem: Usuario) => (await avisos(quem)).acao.filter((i: any) => i.motivo === "periodo_para_aprovar");
    const registrosDeAviso = (): any[] => (ctx.factory.criarAvisoRepository() as any).registros;

    beforeEach(async () => {
        ctx = await criarContexto();
        area = await ctx.factory.criarAreaRepository().criar(new Area("Pessoas"));
        outraArea = await ctx.factory.criarAreaRepository().criar(new Area("Marketing"));
        assessor = await ctx.factory.criarCargoRepository().criar(new Cargo("Assessor"));
        cargoDiretor = await ctx.factory.criarCargoRepository().criar(new Cargo("Diretor de Pessoas", true, undefined, false, 2));
        outro = await nova("Otto Outro", "usr-otto", "membro");
        presidente = await nova("Pri Presidente", "usr-pri", "presidente");
        // Cargos de verdade: os destinatários do aviso são calculados pelo cargo do período aberto, como em produção.
        await darCargo(ctx.factory, ctx.gerente, "gerente");
        await darCargo(ctx.factory, presidente, "presidente");
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    describe("pedir", () => {
        it("sem login: 401", async () => {
            expect((await servidor.chamar("post", base(ctx.membro), { corpo: corpo() })).status).toBe(401);
            expect((await servidor.chamar("get", base(ctx.membro))).status).toBe(401);
        });

        it("a pessoa pede e vê o pedido pendente; não vira período", async () => {
            const r = await pedir({ codigoCargo: assessor.codigo });
            expect(r.status).toBe(200);
            expect(r.corpo).toMatchObject({
                codigoUsuario: ctx.membro.codigo,
                area: { codigo: area.codigo, nome: "Pessoas" },
                cargo: { codigo: assessor.codigo, nome: "Assessor" },
                inicio: "2025-03-01T00:00:00.000Z",
                fim: "2025-09-01T00:00:00.000Z",
                situacao: "pendente",
                motivoRecusa: null,
                decididoEm: null,
                decididoPorNome: null,
                podeDecidir: false,
            });
            const lista = await listar(ctx.membro, ctx.membro);
            expect(lista.status).toBe(200);
            expect(lista.corpo.map((p: any) => p.codigo)).toEqual([r.corpo.codigo]);
            expect(await periodos(ctx.membro)).toEqual([]);
        });

        it("datas com o horário que a tela manda caem no mesmo dia", async () => {
            const r = await pedir({ inicio: "2025-03-01T15:00:00.000Z", fim: "2025-09-01T15:00:00.000Z" });
            expect(r.corpo).toMatchObject({ inicio: "2025-03-01T00:00:00.000Z", fim: "2025-09-01T00:00:00.000Z" });
        });

        it("só a própria pessoa pede: outro membro e a gestão recebem 403", async () => {
            expect((await pedir({}, outro, ctx.membro)).status).toBe(403);
            expect((await pedir({}, ctx.gerente, ctx.membro)).status).toBe(403);
            expect((await listar(ctx.membro, outro)).status).toBe(403);
        });

        it("quem gere o cadastro lê os pedidos, com podeDecidir", async () => {
            await pedir();
            const lista = await listar(ctx.membro, ctx.gerente);
            expect(lista.status).toBe(200);
            expect(lista.corpo).toHaveLength(1);
            expect(lista.corpo[0].podeDecidir).toBe(true);
        });

        it("só período já encerrado: sem fim ou com fim depois de hoje, 400 PEDIDO_SO_PASSADO; fim hoje passa", async () => {
            const amanha = new Date(hoje().getTime() + UM_DIA).toISOString().slice(0, 10);
            for (const fim of [undefined, null, "", amanha]) {
                const r = await pedir({ fim });
                expect([r.status, r.corpo.codigo]).toEqual([400, "PEDIDO_SO_PASSADO"]);
            }
            expect((await pedir({ fim: hoje().toISOString().slice(0, 10) })).status).toBe(200);
        });

        it("entradas erradas dizem o campo: sem área, sem início, fim até o início, área ou cargo que não existem", async () => {
            expect((await pedir({ codigoArea: "" })).corpo.codigo).toBe("CAMPO_OBRIGATORIO");
            expect((await pedir({ inicio: undefined })).corpo.codigo).toBe("CAMPO_OBRIGATORIO");
            expect((await pedir({ inicio: "2025-09-01" })).corpo.codigo).toBe("FIM_NAO_DEPOIS_DO_INICIO");
            expect((await pedir({ codigoArea: "nao-existe" })).status).toBe(404);
            expect((await pedir({ codigoCargo: "nao-existe" })).status).toBe(404);
            expect((await pedir({ inicio: "ontem" })).status).toBe(400);
        });

        it("área ou cargo inativos: 400, como no período lançado pela gestão", async () => {
            const inativa = await ctx.factory.criarAreaRepository().criar(new Area("Extinta", null, false));
            const cargoInativo = await ctx.factory.criarCargoRepository().criar(new Cargo("Extinto", false));
            expect((await pedir({ codigoArea: inativa.codigo })).corpo.codigo).toBe("AREA_INATIVA");
            expect((await pedir({ codigoCargo: cargoInativo.codigo })).corpo.codigo).toBe("CARGO_INATIVO");
        });

        it("cruzar com período real na mesma área: 409 PEDIDO_SOBREPOSTO; em outra área passa", async () => {
            await ctx.factory
                .criarPeriodoAreaRepository()
                .criar(new PeriodoArea(ctx.membro.codigo, area, null, dia("2025-08-01"), dia("2025-12-01"), null));
            const r = await pedir();
            expect([r.status, r.corpo.codigo]).toEqual([409, "PEDIDO_SOBREPOSTO"]);
            // Encostar não é cruzar: o período termina no dia em que o outro começa.
            expect((await pedir({ fim: "2025-08-01" })).status).toBe(200);
            expect((await pedir({ codigoArea: outraArea.codigo })).status).toBe(200);
        });

        it("cruzar com outro pedido pendente da mesma área: 409; pedido recusado não segura", async () => {
            const primeiro = await pedir();
            const r = await pedir({ inicio: "2025-06-01", fim: "2025-10-01" });
            expect([r.status, r.corpo.codigo]).toEqual([409, "PEDIDO_SOBREPOSTO"]);
            expect((await pedir({ inicio: "2025-06-01", fim: "2025-10-01", codigoArea: outraArea.codigo })).status).toBe(200);
            await recusar(ctx.membro, primeiro.corpo.codigo, ctx.gerente, "Datas erradas");
            expect((await pedir({ inicio: "2025-06-01", fim: "2025-10-01" })).status).toBe(200);
        });

        it("no máximo 20 pendentes por pessoa", async () => {
            for (let i = 0; i < 20; i++) {
                const r = await pedir({ inicio: `20${String(i).padStart(2, "0")}-01-01`, fim: `20${String(i).padStart(2, "0")}-06-01` });
                expect(r.status).toBe(200);
            }
            const r = await pedir({ inicio: "2024-01-01", fim: "2024-06-01" });
            expect([r.status, r.corpo.codigo]).toEqual([400, "PEDIDO_LIMITE"]);
        });
    });

    describe("pedido pendente não é período", () => {
        it("não muda áreas, cargo, permissões nem a lista de períodos de quem pediu", async () => {
            // Sem papel de teste: as permissões vêm do cargo de verdade, como em produção.
            const nina = new Usuario("Nina Normal", "nina@konvex.com.br", true, "x", ctx.senioridade, "usr-nina");
            await ctx.factory.criarUsuarioRepository().criar(nina);
            const cargoAssessor = await ctx.factory
                .criarCargoRepository()
                .criar(new Cargo("Assessor de teste", true, undefined, false, 4, PADRAO_MEMBRO));
            await ctx.factory
                .criarPeriodoAreaRepository()
                .criar(new PeriodoArea(nina.codigo, outraArea, cargoAssessor, dia("2026-01-01"), null, null));
            const retrato = async () => ({
                eu: (await servidor.chamar("get", "/auth/me", { usuario: nina })).corpo,
                permissoes: (await servidor.chamar("get", "/auth/permissoes", { usuario: nina })).corpo,
                periodos: await periodos(nina),
                pessoa: (await servidor.chamar("get", `/usuarios/${nina.codigo}`, { usuario: outro })).corpo,
            });
            const antes = await retrato();
            expect(antes.permissoes.cargo).toMatchObject({ nome: "Assessor de teste", posicao: 4 });

            // Pede um período de diretora, com permissão de tudo, na área que lidera a hierarquia.
            const r = await pedir({ codigoCargo: cargoDiretor.codigo, inicio: "2025-01-01", fim: "2025-12-01" }, nina);
            expect(r.status).toBe(200);
            expect(await retrato()).toEqual(antes);
            // E ela não passa a gerir ninguém por causa do pedido.
            expect((await servidor.chamar("get", `/usuarios/${outro.codigo}/perfil`, { usuario: nina })).corpo.podeGerir).toBe(false);
        });
    });

    describe("aprovar", () => {
        it("quem gere a pessoa aprova: vira período, o pedido sai da lista e os avisos trocam de dono", async () => {
            const pedido = (await pedir({ codigoCargo: assessor.codigo })).corpo;
            expect(await paraAprovar(ctx.gerente)).toHaveLength(1);

            const r = await aprovar(ctx.membro, pedido.codigo, ctx.gerente);
            expect(r.status).toBe(200);
            expect(r.corpo.pedido).toMatchObject({ codigo: pedido.codigo, situacao: "aprovado", decididoPorNome: ctx.gerente.nome });
            expect(r.corpo.periodo).toMatchObject({
                area: { nome: "Pessoas" },
                cargo: { nome: "Assessor" },
                inicio: "2025-03-01T00:00:00.000Z",
                fim: "2025-09-01T00:00:00.000Z",
            });

            const lista = await periodos(ctx.membro);
            expect(lista.map((p: any) => [p.area.nome, p.inicio.slice(0, 10), p.fim.slice(0, 10)])).toEqual([
                ["Pessoas", "2025-03-01", "2025-09-01"],
            ]);
            expect(lista[0].codigoRegistradoPor).toBe(ctx.gerente.codigo);
            expect((await listar(ctx.membro, ctx.membro)).corpo).toEqual([]);

            expect(await paraAprovar(ctx.gerente)).toEqual([]);
            expect(await paraAprovar(presidente)).toEqual([]);
            const novidades = (await avisos(ctx.membro)).novidades;
            expect(novidades).toHaveLength(1);
            expect(novidades[0]).toMatchObject({
                tipo: "periodo_aprovado",
                lido: false,
                autor: { codigo: ctx.gerente.codigo },
                pedido: {
                    codigo: pedido.codigo,
                    area: { nome: "Pessoas" },
                    cargo: { nome: "Assessor" },
                    inicio: "2025-03-01",
                    fim: "2025-09-01",
                },
            });
        });

        it("aprovar duas vezes: 409 PEDIDO_JA_DECIDIDO e um período só", async () => {
            const pedido = (await pedir()).corpo;
            expect((await aprovar(ctx.membro, pedido.codigo, ctx.gerente)).status).toBe(200);
            const deNovo = await aprovar(ctx.membro, pedido.codigo, presidente);
            expect([deNovo.status, deNovo.corpo.codigo]).toEqual([409, "PEDIDO_JA_DECIDIDO"]);
            expect((await recusar(ctx.membro, pedido.codigo, ctx.gerente, "x")).corpo.codigo).toBe("PEDIDO_JA_DECIDIDO");
            expect(await periodos(ctx.membro)).toHaveLength(1);
        });

        it("quem não gere a pessoa não decide: membro, a própria pessoa e quem está no mesmo nível", async () => {
            const pedido = (await pedir()).corpo;
            expect((await aprovar(ctx.membro, pedido.codigo, outro)).status).toBe(403);
            expect((await aprovar(ctx.membro, pedido.codigo, ctx.membro)).status).toBe(403);
            expect((await recusar(ctx.membro, pedido.codigo, ctx.membro, "x")).status).toBe(403);
            // Pedido de um gerente: outro gerente (mesma posição) não decide.
            const pedidoDoGerente = (await pedir({}, ctx.gerente)).corpo;
            const colega = await nova("Gil Gerente", "usr-gil", "gerente");
            expect((await aprovar(ctx.gerente, pedidoDoGerente.codigo, colega)).status).toBe(403);
            expect((await listar(ctx.gerente, colega)).status).toBe(403);
            expect((await aprovar(ctx.gerente, pedidoDoGerente.codigo, presidente)).status).toBe(200);
        });

        it("pedido com cargo: só decide quem está acima do cargo pedido", async () => {
            const pedido = (await pedir({ codigoCargo: cargoDiretor.codigo })).corpo;
            const daGestao = (await listar(ctx.membro, ctx.gerente)).corpo;
            expect(daGestao[0].podeDecidir).toBe(false);
            expect((await aprovar(ctx.membro, pedido.codigo, ctx.gerente)).status).toBe(403);
            expect((await recusar(ctx.membro, pedido.codigo, ctx.gerente, "Não foi diretora")).status).toBe(403);
            expect(await periodos(ctx.membro)).toEqual([]);
            // O aviso só vai para quem pode decidir.
            expect(await paraAprovar(ctx.gerente)).toEqual([]);
            expect(await paraAprovar(presidente)).toHaveLength(1);
            expect((await listar(ctx.membro, presidente)).corpo[0].podeDecidir).toBe(true);
            expect((await aprovar(ctx.membro, pedido.codigo, presidente)).status).toBe(200);
        });

        it("se o período já não cabe: 409 com a mensagem da regra e o pedido segue pendente", async () => {
            const pedido = (await pedir()).corpo;
            // Depois do pedido, a gestão lança um período que cruza.
            const lancado = await servidor.chamar("post", `/usuarios/${ctx.membro.codigo}/periodos`, {
                usuario: ctx.gerente,
                corpo: { codigoArea: area.codigo, inicio: "2025-08-01", fim: "2025-12-01" },
            });
            expect(lancado.status).toBe(200);
            const r = await aprovar(ctx.membro, pedido.codigo, ctx.gerente);
            expect([r.status, r.corpo.codigo]).toEqual([409, "PERIODO_SOBREPOSTO"]);
            expect(r.corpo.message).toContain("01/08/2025");
            expect((await listar(ctx.membro, ctx.membro)).corpo[0].situacao).toBe("pendente");
            expect(await periodos(ctx.membro)).toHaveLength(1);
            expect(await paraAprovar(ctx.gerente)).toHaveLength(1);
        });

        it("pedido de outra pessoa na rota, ou que não existe: não decide", async () => {
            const pedido = (await pedir()).corpo;
            expect((await aprovar(outro, pedido.codigo, ctx.gerente)).status).toBe(404);
            expect((await aprovar(ctx.membro, "nao-existe", ctx.gerente)).corpo.codigo).toBe("PEDIDO_JA_DECIDIDO");
            expect(await periodos(outro)).toEqual([]);
        });
    });

    describe("recusar", () => {
        it("motivo obrigatório (400) e de até 500 caracteres", async () => {
            const pedido = (await pedir()).corpo;
            for (const motivo of [undefined, "", "   ", 12]) {
                const r = await recusar(ctx.membro, pedido.codigo, ctx.gerente, motivo);
                expect([r.status, r.corpo.codigo]).toEqual([400, "MOTIVO_OBRIGATORIO"]);
            }
            expect((await recusar(ctx.membro, pedido.codigo, ctx.gerente, "x".repeat(501))).corpo.codigo).toBe("MOTIVO_LONGO");
            expect((await listar(ctx.membro, ctx.membro)).corpo[0].situacao).toBe("pendente");
        });

        it("recusado aparece com o motivo para a pessoa, sai do sininho da gestão e não vira período", async () => {
            const pedido = (await pedir()).corpo;
            const r = await recusar(ctx.membro, pedido.codigo, ctx.gerente, "  Você entrou em abril.  ");
            expect(r.status).toBe(200);
            expect(r.corpo).toMatchObject({ situacao: "recusado", motivoRecusa: "Você entrou em abril.", podeDecidir: false });

            const lista = (await listar(ctx.membro, ctx.membro)).corpo;
            expect(lista).toHaveLength(1);
            expect(lista[0]).toMatchObject({
                situacao: "recusado",
                motivoRecusa: "Você entrou em abril.",
                decididoPorNome: ctx.gerente.nome,
            });
            expect(await periodos(ctx.membro)).toEqual([]);
            expect(await paraAprovar(ctx.gerente)).toEqual([]);
            const novidades = (await avisos(ctx.membro)).novidades;
            expect(novidades[0]).toMatchObject({
                tipo: "periodo_recusado",
                motivo: "Você entrou em abril.",
                pedido: { codigo: pedido.codigo, area: { nome: "Pessoas" }, cargo: null },
            });
        });

        it("recusado há mais de 30 dias sai da lista", async () => {
            const pedido = (await pedir()).corpo;
            await recusar(ctx.membro, pedido.codigo, ctx.gerente, "Datas erradas");
            const repo = ctx.factory.criarPedidoPeriodoRepository();
            const quem = {
                situacao: "recusado" as const,
                motivoRecusa: "Datas erradas",
                decididoPor: ctx.gerente.codigo,
                codigoPeriodo: null,
            };
            await repo.decidir(pedido.codigo, { ...quem, decididoEm: new Date(Date.now() - 29 * UM_DIA) });
            expect((await listar(ctx.membro, ctx.membro)).corpo).toHaveLength(1);
            await repo.decidir(pedido.codigo, { ...quem, decididoEm: new Date(Date.now() - 31 * UM_DIA) });
            expect((await listar(ctx.membro, ctx.membro)).corpo).toEqual([]);
        });
    });

    describe("cancelar", () => {
        it("a própria pessoa cancela o pendente; os avisos saem", async () => {
            const pedido = (await pedir()).corpo;
            expect(registrosDeAviso().filter((a) => a.codigoPedido === pedido.codigo).length).toBeGreaterThan(0);
            expect((await cancelar(ctx.membro, pedido.codigo, ctx.gerente)).status).toBe(403);
            expect((await cancelar(ctx.membro, pedido.codigo, outro)).status).toBe(403);
            const r = await cancelar(ctx.membro, pedido.codigo, ctx.membro);
            expect(r.status).toBe(204);
            expect((await listar(ctx.membro, ctx.membro)).corpo).toEqual([]);
            expect(registrosDeAviso().filter((a) => a.codigoPedido === pedido.codigo)).toEqual([]);
            expect(await paraAprovar(ctx.gerente)).toEqual([]);
            // Cancelado: quem tenta decidir ou cancelar de novo recebe 409.
            expect((await aprovar(ctx.membro, pedido.codigo, ctx.gerente)).corpo.codigo).toBe("PEDIDO_JA_DECIDIDO");
            expect((await cancelar(ctx.membro, pedido.codigo, ctx.membro)).corpo.codigo).toBe("PEDIDO_JA_DECIDIDO");
        });

        it("pedido já decidido não se cancela", async () => {
            const pedido = (await pedir()).corpo;
            await aprovar(ctx.membro, pedido.codigo, ctx.gerente);
            const r = await cancelar(ctx.membro, pedido.codigo, ctx.membro);
            expect([r.status, r.corpo.codigo]).toEqual([409, "PEDIDO_JA_DECIDIDO"]);
            expect(await periodos(ctx.membro)).toHaveLength(1);
        });
    });

    describe("avisos do pedido", () => {
        it("ao pedir: aviso para quem pode decidir, nunca para quem pediu nem para membro", async () => {
            const pedido = (await pedir({ codigoCargo: assessor.codigo })).corpo;
            const destinatarios = registrosDeAviso()
                .filter((a) => a.tipo === "periodo_para_aprovar")
                .map((a) => a.codigoUsuario)
                .sort();
            expect(destinatarios).toEqual([ctx.gerente.codigo, presidente.codigo].sort());
            const itens = await paraAprovar(ctx.gerente);
            expect(itens).toEqual([
                {
                    motivo: "periodo_para_aprovar",
                    pessoa: { codigo: ctx.membro.codigo, nome: ctx.membro.nome, foto: null },
                    pedido: {
                        codigo: pedido.codigo,
                        area: { codigo: area.codigo, nome: "Pessoas" },
                        cargo: { codigo: assessor.codigo, nome: "Assessor" },
                        inicio: "2025-03-01",
                        fim: "2025-09-01",
                    },
                    pedidoEm: expect.any(String),
                },
            ]);
            // Conta no número do sininho de quem decide; para quem pediu, nada.
            expect((await avisos(ctx.gerente)).numero).toBe(1);
            expect(await avisos(ctx.membro)).toMatchObject({ numero: 0, acao: [], novidades: [] });
            // O "para aprovar" não se repete em Novidades.
            expect((await avisos(ctx.gerente)).novidades).toEqual([]);
        });

        it("pedido de gerente: o colega do mesmo nível não é avisado", async () => {
            const colega = await nova("Gil Gerente", "usr-gil", "gerente");
            await darCargo(ctx.factory, colega, "gerente");
            await pedir({}, ctx.gerente);
            const destinatarios = registrosDeAviso()
                .filter((a) => a.tipo === "periodo_para_aprovar")
                .map((a) => a.codigoUsuario);
            expect(destinatarios).toEqual([presidente.codigo]);
        });

        it("quem perdeu o poder de decidir deixa de ver o item, mesmo com o aviso gravado", async () => {
            await pedir();
            expect(await paraAprovar(ctx.gerente)).toHaveLength(1);
            comPapel(ctx.gerente, "membro");
            expect(await paraAprovar(ctx.gerente)).toEqual([]);
        });
    });

    describe("perfil", () => {
        const perfil = async (de: Usuario, quem: Usuario) =>
            (await servidor.chamar("get", `/usuarios/${de.codigo}/perfil`, { usuario: quem })).corpo;

        it("podePedirPeriodo: só no próprio perfil, e não para quem já gere os próprios períodos", async () => {
            expect((await perfil(ctx.membro, ctx.membro)).podePedirPeriodo).toBe(true);
            expect((await perfil(ctx.gerente, ctx.gerente)).podePedirPeriodo).toBe(true);
            expect((await perfil(ctx.membro, ctx.gerente)).podePedirPeriodo).toBe(false);
            expect((await perfil(ctx.membro, outro)).podePedirPeriodo).toBe(false);
            expect((await perfil(presidente, presidente)).podePedirPeriodo).toBe(false);
        });
    });
});
