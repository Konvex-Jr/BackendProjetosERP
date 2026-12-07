import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PedidoPeriodo from "../source/domain/entity/PedidoPeriodo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import Projeto from "../source/domain/entity/Projeto";
import Tarefa from "../source/domain/entity/Tarefa";
import Usuario from "../source/domain/entity/Usuario";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import { hoje } from "../source/shared/datas";
import { criarContexto } from "./fixtures";
import { subirServidor } from "./http/servidorTeste";
import { Papel, comPapel } from "./papel";

const UM_DIA = 86_400_000;

/** Sessão 26a: GET /avisos e PATCH /avisos/lidos, com sigilo, corte de 30 e limpeza. */
describe("Avisos (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let diretor: Usuario;
    let trainee: Usuario;
    let sobrecarregado: Usuario;
    let normal: Projeto;
    let sigiloso: Projeto;
    const dia = hoje();

    const tarefa = (projeto: Projeto, titulo: string, codigo: string, responsaveis: Usuario[]) =>
        new Tarefa(
            projeto,
            titulo,
            dia,
            new Date(dia.getTime() + 10 * UM_DIA),
            StatusTarefa.PENDENTE,
            null,
            null,
            [],
            responsaveis,
            [],
            codigo,
            null,
            null,
            null,
        );
    const avisar = (codigoUsuario: string, codigoTarefa: string) =>
        ctx.factory
            .criarAvisoRepository()
            .criarVarios([
                { codigoUsuario, tipo: "tarefa_recebida", codigoTarefa, codigoCapacitacao: null, codigoAutor: ctx.gerente.codigo },
            ]);
    /** O repositório em memória não deixa escolher as datas: ajusta direto nos registros. */
    const registros = (): any[] => (ctx.factory.criarAvisoRepository() as any).registros;

    beforeEach(async () => {
        ctx = await criarContexto();
        const usuarios = ctx.factory.criarUsuarioRepository();
        const novo = async (nome: string, perfil: Papel, codigo: string, status = StatusPessoa.ATIVO) => {
            const u = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo, { status }), perfil);
            await usuarios.criar(u);
            return u;
        };
        diretor = await novo("Dora Diretora", "diretor", "usr-dora");
        trainee = await novo("Téo Trainee", "membro", "usr-teo", StatusPessoa.TRAINEE);
        sobrecarregado = await novo("Sol Sobrecarga", "membro", "usr-sol");

        const area = await ctx.factory.criarAreaRepository().criar(new Area("Projetos"));
        const cargo = await ctx.factory.criarCargoRepository().criar(new Cargo("Assessor", true, undefined, false));
        await ctx.factory
            .criarPeriodoAreaRepository()
            .criar(new PeriodoArea(sobrecarregado.codigo, area, cargo, new Date("2026-01-01T00:00:00.000Z"), null, null));

        const projetos = ctx.factory.criarProjetoRepository();
        const inicio = new Date(dia.getTime() - 30 * UM_DIA);
        const fim = new Date(dia.getTime() + 60 * UM_DIA);
        normal = await projetos.criar(new Projeto("Normal", "d", inicio, fim, undefined, [ctx.membro, trainee, sobrecarregado], "p-nor"));
        sigiloso = await projetos.criar(
            new Projeto("Projeto Secreto", "d", inicio, fim, undefined, [ctx.membro], "p-sig", { criadoPor: diretor.codigo }),
        );
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("sem login: 401 nos dois", async () => {
        expect((await servidor.chamar("get", "/avisos")).status).toBe(401);
        expect((await servidor.chamar("patch", "/avisos/lidos", { corpo: {} })).status).toBe(401);
    });

    it("membro recebe tarefa de outro: 1 não lido, com título, projeto e autor", async () => {
        await ctx.factory.criarTarefaRepository().criar(tarefa(normal, "Relatório", "t-1", [ctx.membro]));
        await avisar(ctx.membro.codigo, "t-1");
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
        expect(r.status).toBe(200);
        expect(r.corpo.numero).toBe(1);
        expect(r.corpo.acao).toEqual([]);
        expect(r.corpo.novidades).toHaveLength(1);
        expect(r.corpo.novidades[0]).toMatchObject({
            tipo: "tarefa_recebida",
            lido: false,
            autor: { codigo: ctx.gerente.codigo, nome: ctx.gerente.nome, foto: null },
            tarefa: { codigo: "t-1", titulo: "Relatório", projeto: { codigo: "p-nor", nome: "Normal" } },
        });
    });

    it("saiu da equipe do sigiloso (segue responsável): aviso some e a tarefa sai da situação", async () => {
        const outra = comPapel(new Usuario("Out", "out@konvex.com.br", true, "x", ctx.senioridade, "usr-out"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(outra);
        const atrasada = new Tarefa(
            sigiloso,
            "Segredo",
            new Date(dia.getTime() - 10 * UM_DIA),
            new Date(dia.getTime() - 2 * UM_DIA),
            StatusTarefa.PENDENTE,
            null,
            null,
            [],
            [outra],
            [],
            "t-sig",
        );
        await ctx.factory.criarTarefaRepository().criar(atrasada);
        await avisar(outra.codigo, "t-sig");
        const r = await servidor.chamar("get", "/avisos", { usuario: outra });
        expect(r.corpo).toEqual({ numero: 0, acao: [], novidades: [], equipe: [], limiteSobrecarga: null });
        // quem vê (diretor, que também é responsável) recebe
        await ctx.factory
            .criarTarefaRepository()
            .criar(
                new Tarefa(
                    sigiloso,
                    "Segredo 2",
                    atrasada.dataInicio,
                    atrasada.dataFim,
                    StatusTarefa.PENDENTE,
                    null,
                    null,
                    [],
                    [diretor],
                    [],
                    "t-sig2",
                ),
            );
        await avisar(diretor.codigo, "t-sig2");
        const d = await servidor.chamar("get", "/avisos", { usuario: diretor });
        expect(d.corpo.numero).toBe(2);
        expect(d.corpo.acao[0]).toMatchObject({ motivo: "atrasada", dias: 2, tarefa: { codigo: "t-sig2" } });
    });

    it("gerente fora do sigiloso (acesso resumo): título não aparece nos gravados nem na situação", async () => {
        comPapel(ctx.gerente, "gerenteDaArea");
        await ctx.factory
            .criarTarefaRepository()
            .criar(
                new Tarefa(
                    sigiloso,
                    "Título secreto",
                    new Date(dia.getTime() - 10 * UM_DIA),
                    new Date(dia.getTime() - 2 * UM_DIA),
                    StatusTarefa.PENDENTE,
                    null,
                    null,
                    [],
                    [ctx.gerente],
                    [],
                    "t-res",
                ),
            );
        await avisar(ctx.gerente.codigo, "t-res");
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
        expect(r.status).toBe(200);
        expect(r.corpo.numero).toBe(0);
        expect(r.corpo.novidades).toEqual([]);
        expect(r.corpo.acao).toEqual([]);
        expect(JSON.stringify(r.corpo)).not.toContain("Título secreto");
    });

    it("tarefa excluída: aviso some", async () => {
        await ctx.factory.criarTarefaRepository().criar(tarefa(normal, "Relatório", "t-1", [ctx.membro]));
        await avisar(ctx.membro.codigo, "t-1");
        await ctx.factory.criarTarefaRepository().excluir("t-1");
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
        expect(r.corpo).toMatchObject({ numero: 0, novidades: [] });
    });

    it("35 avisos: devolve 30 novidades e o número conta as 30 não lidas mostradas", async () => {
        const repo = ctx.factory.criarTarefaRepository();
        for (let i = 0; i < 35; i++) {
            await repo.criar(tarefa(normal, `T${i}`, `t-${i}`, [ctx.membro]));
            await avisar(ctx.membro.codigo, `t-${i}`);
        }
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
        expect(r.corpo.novidades).toHaveLength(30);
        expect(r.corpo.numero).toBe(30);
        expect(r.corpo.novidades[0].tarefa.codigo).toBe("t-34");
    });

    it("lido sai das novidades; lido há 31 dias é apagado, há 29 fica gravado", async () => {
        const repo = ctx.factory.criarTarefaRepository();
        await repo.criar(tarefa(normal, "Velha", "t-velha", [ctx.membro]));
        await repo.criar(tarefa(normal, "Recente", "t-recente", [ctx.membro]));
        await avisar(ctx.membro.codigo, "t-velha");
        await avisar(ctx.membro.codigo, "t-recente");
        for (const reg of registros()) reg.lidoEm = new Date(Date.now() - (reg.codigoTarefa === "t-velha" ? 31 : 29) * UM_DIA);
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
        expect(r.corpo.novidades).toEqual([]);
        expect(r.corpo.numero).toBe(0);
        expect(registros().map((g) => g.codigoTarefa)).toEqual(["t-recente"]);
    });

    it("35 atrasadas: ação corta em 30 e o número conta as 35", async () => {
        const repo = ctx.factory.criarTarefaRepository();
        for (let i = 0; i < 35; i++) {
            const t = tarefa(normal, `A${i}`, `t-a${i}`, [ctx.membro]);
            Object.assign(t, { dataInicio: new Date(dia.getTime() - 40 * UM_DIA), dataFim: new Date(dia.getTime() - (i + 1) * UM_DIA) });
            await repo.criar(t);
        }
        const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
        expect(r.corpo.acao).toHaveLength(30);
        expect(r.corpo.numero).toBe(35);
        expect(r.corpo.acao[0]).toMatchObject({ motivo: "atrasada", dias: 35, tarefa: { codigo: "t-a34" } });
    });

    describe("equipe (sobrecarga)", () => {
        const darTarefas = async (pessoa: Usuario, quantas: number, prefixo: string) => {
            const repo = ctx.factory.criarTarefaRepository();
            for (let i = 0; i < quantas; i++) await repo.criar(tarefa(normal, `${prefixo}${i}`, `${prefixo}-${i}`, [pessoa]));
        };

        it("membro recebe equipe vazia e limite nulo", async () => {
            await darTarefas(sobrecarregado, 9, "s");
            const r = await servidor.chamar("get", "/avisos", { usuario: ctx.membro });
            expect(r.corpo.equipe).toEqual([]);
            expect(r.corpo.limiteSobrecarga).toBeNull();
        });

        it("gestão vê quem passa do limite (8 = ok, 9 = sobrecarga), com a atrasada de semana passada contando", async () => {
            await darTarefas(sobrecarregado, 8, "s");
            await darTarefas(trainee, 8, "tr");
            const passada = tarefa(normal, "Velha", "s-velha", [sobrecarregado]);
            Object.assign(passada, { dataInicio: new Date(dia.getTime() - 30 * UM_DIA), dataFim: new Date(dia.getTime() - 8 * UM_DIA) });
            await ctx.factory.criarTarefaRepository().criar(passada);
            const r = await servidor.chamar("get", "/avisos", { usuario: diretor });
            expect(r.corpo.limiteSobrecarga).toBe(8);
            expect(r.corpo.equipe).toEqual([{ codigo: sobrecarregado.codigo, nome: "Sol Sobrecarga", foto: null, carga: 9 }]);
            expect(r.corpo.numero).toBe(0);
        });

        it("limite vem da configuração", async () => {
            await ctx.factory.criarConfigAvisosRepository().salvar({ limiteSobrecarga: 2 });
            await darTarefas(sobrecarregado, 3, "s");
            await darTarefas(trainee, 2, "tr");
            const r = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
            expect(r.corpo.limiteSobrecarga).toBe(2);
            expect(r.corpo.equipe.map((p: any) => [p.codigo, p.carga])).toEqual([[sobrecarregado.codigo, 3]]);
        });
    });

    describe("pedido de período (sessão 34a)", () => {
        const gravar = async (extra: object = {}) => {
            const area = await ctx.factory.criarAreaRepository().criar(new Area("Pessoas"));
            const pedido = await ctx.factory.criarPedidoPeriodoRepository().criar(
                new PedidoPeriodo({
                    codigoUsuario: ctx.membro.codigo,
                    area: { codigo: area.codigo, nome: area.nome },
                    cargo: null,
                    inicio: new Date("2025-03-01T00:00:00.000Z"),
                    fim: new Date("2025-09-01T00:00:00.000Z"),
                    ...extra,
                }),
            );
            const aviso = (codigoUsuario: string, tipo: any, codigoPedido: string = pedido.codigo) =>
                ctx.factory
                    .criarAvisoRepository()
                    .criarVarios([
                        { codigoUsuario, tipo, codigoTarefa: null, codigoCapacitacao: null, codigoAutor: ctx.membro.codigo, codigoPedido },
                    ]);
            return { pedido, aviso };
        };
        const ler = async (quem: Usuario) => (await servidor.chamar("get", "/avisos", { usuario: quem })).corpo;
        const deAcao = (corpo: any) => corpo.acao.filter((i: any) => i.motivo === "periodo_para_aprovar");

        it("o item fica mesmo depois de lido e leva a pessoa e o pedido; aviso repetido conta uma vez", async () => {
            const { pedido, aviso } = await gravar();
            await aviso(ctx.gerente.codigo, "periodo_para_aprovar");
            await aviso(ctx.gerente.codigo, "periodo_para_aprovar");
            await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.gerente });
            const r = await ler(ctx.gerente);
            expect(deAcao(r)).toHaveLength(1);
            expect(deAcao(r)[0]).toMatchObject({
                pessoa: { codigo: ctx.membro.codigo, nome: ctx.membro.nome },
                pedido: { codigo: pedido.codigo, area: { nome: "Pessoas" }, cargo: null, inicio: "2025-03-01", fim: "2025-09-01" },
            });
            expect(r.numero).toBe(1);
            expect(r.novidades).toEqual([]);
        });

        it("pedido que sumiu ou já foi decidido: aviso ignorado, sem contar no número", async () => {
            const { pedido, aviso } = await gravar();
            await aviso(ctx.gerente.codigo, "periodo_para_aprovar");
            await aviso(ctx.gerente.codigo, "periodo_para_aprovar", "pedido-que-nao-existe");
            await aviso(ctx.membro.codigo, "periodo_aprovado", "pedido-que-nao-existe");
            await ctx.factory.criarPedidoPeriodoRepository().decidir(pedido.codigo, {
                situacao: "recusado",
                motivoRecusa: "Datas erradas",
                decididoPor: diretor.codigo,
                decididoEm: new Date(),
                codigoPeriodo: null,
            });
            expect(await ler(ctx.gerente)).toMatchObject({ numero: 0, acao: [], novidades: [] });
            expect(await ler(ctx.membro)).toMatchObject({ numero: 0, novidades: [] });
        });

        it("quem não pode decidir não vê o item, mesmo com o aviso gravado; novidade de pedido alheio não aparece", async () => {
            const { aviso } = await gravar();
            await aviso(trainee.codigo, "periodo_para_aprovar");
            await aviso(trainee.codigo, "periodo_aprovado");
            expect(await ler(trainee)).toMatchObject({ numero: 0, acao: [], novidades: [] });
        });

        it("aprovado e recusado vão para Novidades de quem pediu; o motivo só no recusado", async () => {
            const { pedido, aviso } = await gravar();
            await aviso(ctx.membro.codigo, "periodo_aprovado");
            let r = await ler(ctx.membro);
            expect(r.numero).toBe(1);
            expect(r.novidades[0]).toMatchObject({ tipo: "periodo_aprovado", lido: false, pedido: { codigo: pedido.codigo } });
            expect(r.novidades[0]).not.toHaveProperty("motivo");
            await ctx.factory.criarPedidoPeriodoRepository().decidir(pedido.codigo, {
                situacao: "recusado",
                motivoRecusa: "Datas erradas",
                decididoPor: diretor.codigo,
                decididoEm: new Date(),
                codigoPeriodo: null,
            });
            await aviso(ctx.membro.codigo, "periodo_recusado");
            r = await ler(ctx.membro);
            expect(r.novidades[0]).toMatchObject({ tipo: "periodo_recusado", motivo: "Datas erradas", pedido: { codigo: pedido.codigo } });
        });
    });

    describe("para aprovar", () => {
        const pedir = async (projeto: Projeto, codigo: string, aprovador: Usuario) => {
            await ctx.factory.criarTarefaRepository().criar(tarefa(projeto, "Entrega", codigo, [ctx.membro]));
            const p = await servidor.chamar("patch", `/tarefas/${codigo}/status`, { usuario: ctx.membro, corpo: { status: "concluida" } });
            expect(p.corpo.status).toBe("analise");
            await ctx.factory.criarAvisoRepository().criarVarios([
                {
                    codigoUsuario: aprovador.codigo,
                    tipo: "tarefa_para_aprovar",
                    codigoTarefa: codigo,
                    codigoCapacitacao: null,
                    codigoAutor: ctx.membro.codigo,
                },
            ]);
        };
        const doTipo = (corpo: any) => corpo.acao.filter((i: any) => i.motivo === "para_aprovar");

        it("aprovador vê o item (mesmo lido); depois de aprovar, some da ação e, lido, não volta às novidades", async () => {
            await pedir(normal, "t-ap", ctx.gerente);
            await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.gerente });
            const r = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
            expect(doTipo(r.corpo)).toEqual([
                {
                    motivo: "para_aprovar",
                    pedidoPor: { codigo: ctx.membro.codigo, nome: ctx.membro.nome, foto: null },
                    pedidoEm: expect.any(String),
                    tarefa: {
                        codigo: "t-ap",
                        titulo: "Entrega",
                        dataFim: expect.any(String),
                        projeto: { codigo: "p-nor", nome: "Normal" },
                    },
                    podeAprovar: true,
                },
            ]);
            expect(r.corpo.numero).toBe(1);
            const a = await servidor.chamar("patch", "/tarefas/t-ap/status", { usuario: ctx.gerente, corpo: { status: "concluida" } });
            expect(a.corpo.status).toBe("concluida");
            const depois = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
            expect(doTipo(depois.corpo)).toEqual([]);
            expect(depois.corpo.novidades.map((n: any) => n.tipo)).not.toContain("tarefa_para_aprovar");
        });

        it("aprovar com statusEsperado: tarefa que saiu de análise dá 409 TAREFA_MUDOU e não conclui", async () => {
            await pedir(normal, "t-ap", ctx.gerente);
            // O responsável retira o pedido (volta para andamento) depois que o painel do aprovador abriu.
            const r = await servidor.chamar("patch", "/tarefas/t-ap/status", { usuario: ctx.membro, corpo: { status: "andamento" } });
            expect(r.corpo.status).toBe("andamento");
            const a = await servidor.chamar("patch", "/tarefas/t-ap/status", {
                usuario: ctx.gerente,
                corpo: { status: "concluida", statusEsperado: "analise" },
            });
            expect(a.status).toBe(409);
            expect(a.corpo.codigo).toBe("TAREFA_MUDOU");
            expect(a.corpo.message).toBe("A tarefa mudou desde que o painel abriu. Confira e tente de novo.");
            expect((await ctx.factory.criarTarefaRepository().buscarPorCodigo("t-ap"))!.status).toBe("andamento");
        });

        it("aprovar com statusEsperado: ainda em análise conclui; já concluída dá 409; valor inválido dá 400", async () => {
            await pedir(normal, "t-ap", ctx.gerente);
            const ok = await servidor.chamar("patch", "/tarefas/t-ap/status", {
                usuario: ctx.gerente,
                corpo: { status: "concluida", statusEsperado: "analise" },
            });
            expect(ok.status).toBe(200);
            expect(ok.corpo.status).toBe("concluida");
            const de2 = await servidor.chamar("patch", "/tarefas/t-ap/status", {
                usuario: ctx.gerente,
                corpo: { status: "concluida", statusEsperado: "analise" },
            });
            expect(de2.status).toBe(409);
            const ruim = await servidor.chamar("patch", "/tarefas/t-ap/status", {
                usuario: ctx.gerente,
                corpo: { status: "concluida", statusEsperado: "xyz" },
            });
            expect(ruim.status).toBe(400);
        });

        it("dois pedidos da mesma tarefa: um item só", async () => {
            await pedir(normal, "t-ap", ctx.gerente);
            await ctx.factory.criarAvisoRepository().criarVarios([
                {
                    codigoUsuario: ctx.gerente.codigo,
                    tipo: "tarefa_para_aprovar",
                    codigoTarefa: "t-ap",
                    codigoCapacitacao: null,
                    codigoAutor: null,
                },
            ]);
            const r = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
            expect(doTipo(r.corpo)).toHaveLength(1);
        });

        it("quem perde tarefas.aprovar deixa de ver", async () => {
            comPapel(sobrecarregado, "gerente");
            await pedir(normal, "t-ap", sobrecarregado);
            expect(doTipo((await servidor.chamar("get", "/avisos", { usuario: sobrecarregado })).corpo)).toHaveLength(1);
            comPapel(sobrecarregado, "membro");
            const r = await servidor.chamar("get", "/avisos", { usuario: sobrecarregado });
            expect(doTipo(r.corpo)).toEqual([]);
            expect(r.corpo.novidades).toHaveLength(1);
        });

        it("projeto sem acesso completo: nada aparece", async () => {
            comPapel(ctx.gerente, "gerenteDaArea");
            await pedir(sigiloso, "t-sec", ctx.gerente);
            const r = await servidor.chamar("get", "/avisos", { usuario: ctx.gerente });
            expect(r.corpo.acao).toEqual([]);
            expect(r.corpo.novidades).toEqual([]);
            expect(r.corpo.numero).toBe(0);
        });
    });

    describe("PATCH /avisos/lidos", () => {
        beforeEach(async () => {
            const repo = ctx.factory.criarTarefaRepository();
            await repo.criar(tarefa(normal, "Minha", "t-1", [ctx.membro, trainee]));
            await avisar(ctx.membro.codigo, "t-1");
            await avisar(trainee.codigo, "t-1");
        });

        it("código de outra pessoa: 200 e o dela segue não lido", async () => {
            const dela = registros().find((r) => r.codigoUsuario === trainee.codigo).codigo;
            const r = await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.membro, corpo: { codigos: [dela] } });
            expect(r.status).toBe(200);
            expect(r.corpo).toEqual({ numero: 1 });
            expect((await servidor.chamar("get", "/avisos", { usuario: trainee })).corpo.numero).toBe(1);
        });

        it("código malformado: 200 sem efeito", async () => {
            const r = await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.membro, corpo: { codigos: ["x"] } });
            expect(r.status).toBe(200);
            expect(r.corpo).toEqual({ numero: 1 });
        });

        it("codigos que não é lista: 400", async () => {
            for (const codigos of ["x", [1]]) {
                const r = await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.membro, corpo: { codigos } });
                expect(r.status).toBe(400);
                expect(r.corpo.codigo).toBe("AVISOS_CODIGOS_INVALIDOS");
            }
        });

        it("sem corpo ou sem codigos: marca todos", async () => {
            const r = await servidor.chamar("patch", "/avisos/lidos", { usuario: ctx.membro });
            expect(r.status).toBe(200);
            expect(r.corpo).toEqual({ numero: 0 });
            expect((await servidor.chamar("get", "/avisos", { usuario: ctx.membro })).corpo.novidades).toEqual([]);
            expect((await servidor.chamar("get", "/avisos", { usuario: trainee })).corpo.numero).toBe(1);
        });
    });
});
