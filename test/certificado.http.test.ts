import { criarContexto } from "./fixtures";
import { subirServidor } from "./http/servidorTeste";
import { comPapel } from "./papel";
import Usuario from "../source/domain/entity/Usuario";
import Projeto from "../source/domain/entity/Projeto";
import Participacao from "../source/domain/entity/Participacao";
import Tarefa from "../source/domain/entity/Tarefa";
import Area from "../source/domain/entity/Area";
import StatusProjeto from "../source/domain/enum/StatusProjeto";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import TipoProjeto from "../source/domain/enum/TipoProjeto";

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("Certificado por projeto (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let exMembro: Usuario;
    let trainee: Usuario;
    let fora: Usuario;

    const criarProjeto = (codigo: string, status: StatusProjeto, participacoes: Participacao[], extra = {}) =>
        ctx.factory
            .criarProjetoRepository()
            .criar(new Projeto(`Projeto ${codigo}`, "d", dia("2026-03-01"), dia("2026-04-30"), status, participacoes, codigo, extra));
    const tarefa = (p: Projeto, codigo: string, quem: Usuario[], horas: number | null, status = StatusTarefa.CONCLUIDA) =>
        ctx.factory
            .criarTarefaRepository()
            .criar(
                new Tarefa(
                    p,
                    `Tarefa ${codigo}`,
                    dia("2026-03-05"),
                    dia("2026-04-20"),
                    status,
                    null,
                    status === StatusTarefa.CONCLUIDA ? dia("2026-04-10") : null,
                    [],
                    quem,
                    [],
                    codigo,
                    null,
                    null,
                    null,
                    { horasEstimadas: horas },
                ),
            );
    const configurar = (presidenteNome: string, orientadorNome: string) =>
        ctx.factory.criarConfigCertificadoRepository().salvar({ presidenteNome, orientadorNome });

    beforeEach(async () => {
        ctx = await criarContexto();
        exMembro = comPapel(new Usuario("Edu Ex", "edu@konvex.com.br", true, "x", ctx.senioridade, "usr-edu"), "membro");
        trainee = comPapel(
            new Usuario("Teo Trainee", "teo@konvex.com.br", true, "x", ctx.senioridade, "usr-teo", { status: StatusPessoa.TRAINEE }),
            "membro",
        );
        fora = comPapel(new Usuario("Fábio Fora", "fabio@konvex.com.br", true, "x", ctx.senioridade, "usr-fabio"), "membro");
        for (const u of [exMembro, trainee, fora]) await ctx.factory.criarUsuarioRepository().criar(u);
        const concluido = await criarProjeto("p-ok", StatusProjeto.CONCLUIDO, [
            new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") }),
            new Participacao(exMembro, { dataEntrada: dia("2026-03-01"), dataSaida: dia("2026-03-31") }),
            new Participacao(trainee, { dataEntrada: dia("2026-03-01") }),
        ]);
        await tarefa(concluido, "t1", [ctx.membro], 1.5);
        await tarefa(concluido, "t2", [ctx.membro, exMembro], 2);
        await tarefa(concluido, "t3", [ctx.membro], null);
        await tarefa(concluido, "t4", [ctx.membro], 5, StatusTarefa.PENDENTE);
        await tarefa(concluido, "t5", [ctx.membro], 4);
        await ctx.factory.criarTarefaRepository().moverParaLixeira("t5", ctx.membro.codigo, new Date());
        await criarProjeto("p-andamento", StatusProjeto.EM_EXECUCAO, [new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") })]);
        const area = await ctx.factory.criarAreaRepository().criar(new Area("Marketing"));
        await criarProjeto("p-geral", StatusProjeto.CONCLUIDO, [new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") })], {
            area,
            tipo: TipoProjeto.INTERNO,
            geralDaArea: true,
        });
        await configurar("Ana Presidente", "Prof. Rui Lima");
        servidor = await subirServidor(ctx.factory);
    });
    afterEach(async () => servidor.fechar());

    it("sem login: 401", async () => {
        expect((await servidor.chamar("get", "/certificados")).status).toBe(401);
        expect((await servidor.chamar("get", "/certificados/projetos/p-ok")).status).toBe(401);
    });

    it("lista só os concluídos não gerais de que a pessoa participou", async () => {
        const r = await servidor.chamar("get", "/certificados", { usuario: ctx.membro });
        expect(r.status).toBe(200);
        expect(r.corpo).toEqual([
            {
                codigoProjeto: "p-ok",
                projeto: "Projeto p-ok",
                classe: null,
                inicio: "2026-03-01",
                fim: "2026-04-10", // última conclusão de tarefa do projeto

                horas: 3.5,
                tarefasSemHoras: 1,
            },
        ]);
        expect((await servidor.chamar("get", "/certificados", { usuario: fora })).corpo).toEqual([]);
    });

    it("certificado: horas sem a aberta nem a da lixeira, com os nomes da configuração", async () => {
        const r = await servidor.chamar("get", "/certificados/projetos/p-ok", { usuario: ctx.membro });
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({
            pessoa: "Ana Silva",
            horas: 3.5,
            tarefasConcluidas: 3,
            tarefasSemHoras: 1,
            destaques: ["Tarefa t2", "Tarefa t1", "Tarefa t3"],
            presidenteNome: "Ana Presidente",
            orientadorNome: "Prof. Rui Lima",
        });
    });

    it("ex-membro e trainee geram o próprio", async () => {
        const ex = await servidor.chamar("get", "/certificados/projetos/p-ok", { usuario: exMembro });
        expect(ex.status).toBe(200);
        expect(ex.corpo).toMatchObject({ inicio: "2026-03-01", fim: "2026-03-31", horas: 2 });
        expect((await servidor.chamar("get", "/certificados", { usuario: exMembro })).corpo).toHaveLength(1);
        expect((await servidor.chamar("get", "/certificados/projetos/p-ok", { usuario: trainee })).status).toBe(200);
    });

    it("quem não participou, projeto inexistente e geral: 404", async () => {
        expect((await servidor.chamar("get", "/certificados/projetos/p-ok", { usuario: fora })).status).toBe(404);
        expect((await servidor.chamar("get", "/certificados/projetos/nao-existe", { usuario: ctx.membro })).status).toBe(404);
        expect((await servidor.chamar("get", "/certificados/projetos/p-geral", { usuario: ctx.membro })).status).toBe(404);
    });

    it("projeto não concluído: 400 PROJETO_NAO_CONCLUIDO", async () => {
        const r = await servidor.chamar("get", "/certificados/projetos/p-andamento", { usuario: ctx.membro });
        expect(r.status).toBe(400);
        expect(r.corpo.codigo ?? r.corpo.code).toBe("PROJETO_NAO_CONCLUIDO");
    });

    it("configuração incompleta: 400 CERTIFICADO_SEM_CONFIGURACAO; a lista segue", async () => {
        await configurar("Ana Presidente", "");
        const r = await servidor.chamar("get", "/certificados/projetos/p-ok", { usuario: ctx.membro });
        expect(r.status).toBe(400);
        expect(r.corpo.codigo ?? r.corpo.code).toBe("CERTIFICADO_SEM_CONFIGURACAO");
        expect((await servidor.chamar("get", "/certificados", { usuario: ctx.membro })).status).toBe(200);
    });
});
