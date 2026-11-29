import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import Projeto from "../source/domain/entity/Projeto";
import Tarefa from "../source/domain/entity/Tarefa";
import Usuario from "../source/domain/entity/Usuario";
import PrioridadeTarefa from "../source/domain/enum/PrioridadeTarefa";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import { hoje } from "../source/shared/datas";
import { criarContexto } from "./fixtures";
import { subirServidor } from "./http/servidorTeste";
import { Papel, comPapel } from "./papel";

const UM_DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Sessão 32b: GET /ocupacao com contagens por período; detalhe por pessoa com sigilo. */
describe("Ocupação por contagem (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let assessor: Usuario; // tem uma tarefa de hoje no projeto em que só ele está
    let fora: Usuario; // membro sem relação com o sigiloso
    let diretor: Usuario;
    let trainee: Usuario;
    let alumni: Usuario;
    let area: Area;
    const dia = hoje();

    const novaTarefa = (projeto: Projeto, titulo: string, status = StatusTarefa.PENDENTE, codigo?: string) =>
        new Tarefa(
            projeto,
            titulo,
            dia,
            dia,
            status,
            PrioridadeTarefa.P2,
            null,
            status === StatusTarefa.CONCLUIDA ? dia : null,
            null,
            [assessor],
            [],
            codigo,
        );

    beforeEach(async () => {
        ctx = await criarContexto();
        const usuarios = ctx.factory.criarUsuarioRepository();
        const novo = async (nome: string, perfil: Papel, codigo: string, status = StatusPessoa.ATIVO) => {
            const u = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo, { status }), perfil);
            await usuarios.criar(u);
            return u;
        };
        assessor = await novo("Ivo Assessor", "membro", "usr-ivo");
        fora = await novo("Fê Fora", "membro", "usr-fe");
        diretor = await novo("Dora Diretora", "diretor", "usr-dora");
        trainee = await novo("Téo Trainee", "membro", "usr-teo", StatusPessoa.TRAINEE);
        alumni = await novo("Alu Alumni", "membro", "usr-alu", StatusPessoa.INATIVO);

        area = await ctx.factory.criarAreaRepository().criar(new Area("Projetos"));
        const cargo = await ctx.factory.criarCargoRepository().criar(new Cargo("Assessor", true, undefined, false));
        await ctx.factory
            .criarPeriodoAreaRepository()
            .criar(new PeriodoArea(assessor.codigo, area, cargo, new Date("2026-01-01T00:00:00.000Z"), null, null));

        const projetos = ctx.factory.criarProjetoRepository();
        const inicio = new Date(dia.getTime() - 30 * UM_DIA);
        const fim = new Date(dia.getTime() + 60 * UM_DIA);
        const sigiloso = await projetos.criar(
            new Projeto("Projeto Secreto", "d", inicio, fim, undefined, [assessor], "p-sig", { criadoPor: "usr-dora" }),
        );
        await projetos.criar(new Projeto("Normal", "d", inicio, fim, undefined, [assessor, ctx.membro], "p-nor"));
        await ctx.factory.criarTarefaRepository().criar(novaTarefa(sigiloso, "Título secreto", undefined, "t-sig"));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    describe("GET /ocupacao", () => {
        it("sem login: 401", async () => {
            expect((await servidor.chamar("get", "/ocupacao")).status).toBe(401);
            expect((await servidor.chamar("get", "/ocupacao/usr-ivo")).status).toBe(401);
        });

        it("logado recebe ativos e trainees (sem inativos) com as contagens da semana", async () => {
            const r = await servidor.chamar("get", "/ocupacao", { usuario: fora });
            expect(r.status).toBe(200);
            const codigos = r.corpo.map((p: any) => p.codigoUsuario).sort();
            expect(codigos).toEqual(
                [ctx.membro.codigo, ctx.gerente.codigo, diretor.codigo, fora.codigo, assessor.codigo, trainee.codigo].sort(),
            );
            expect(codigos).not.toContain(alumni.codigo);
            expect(r.corpo.find((p: any) => p.codigoUsuario === assessor.codigo)).toEqual({
                codigoUsuario: assessor.codigo,
                nome: "Ivo Assessor",
                abertas: 1,
                vencem: 1,
                atrasadas: 0,
                emAnalise: 0,
                projetos: 2,
            });
            const texto = JSON.stringify(r.corpo);
            expect(texto).not.toContain("Título secreto");
            expect(texto).not.toContain("percentual");
        });

        it("período inválido: 400 PERIODO_INVALIDO; pessoa inexistente: 404", async () => {
            for (const q of [
                "de=2026-12-01&ate=2026-11-30",
                "de=2026-02-30&ate=2026-03-01",
                "de=ontem&ate=2026-01-01",
                "de=2026-01-01&ate=2026-1-5",
            ]) {
                const r = await servidor.chamar("get", `/ocupacao?${q}`, { usuario: fora });
                expect(r.status).toBe(400);
                expect(r.corpo.codigo).toBe("PERIODO_INVALIDO");
            }
            expect((await servidor.chamar("get", "/ocupacao/usr-ivo?de=x&ate=y", { usuario: fora })).corpo.codigo).toBe("PERIODO_INVALIDO");
            expect((await servidor.chamar("get", "/ocupacao/usr-nao-existe", { usuario: fora })).status).toBe(404);
        });

        it("período longo (dois anos) é aceito", async () => {
            const r = await servidor.chamar("get", "/ocupacao?de=2025-01-01&ate=2026-12-31", { usuario: fora });
            expect(r.status).toBe(200);
        });

        it("período passado sem a tarefa: zero abertas", async () => {
            const de = iso(new Date(dia.getTime() - 21 * UM_DIA));
            const ate = iso(new Date(dia.getTime() - 14 * UM_DIA));
            const r = await servidor.chamar("get", `/ocupacao/usr-ivo?de=${de}&ate=${ate}`, { usuario: diretor });
            expect(r.status).toBe(200);
            expect(r.corpo).toMatchObject({ de, ate, contagem: { abertas: 0, vencem: 0 }, itens: [] });
        });
    });

    describe("GET /ocupacao/:codigoUsuario (detalhe)", () => {
        it("quem não abre o projeto: linha do projeto com a quantidade, sem título", async () => {
            const r = await servidor.chamar("get", "/ocupacao/usr-ivo", { usuario: fora });
            expect(r.status).toBe(200);
            expect(r.corpo.contagem).toMatchObject({ abertas: 1, vencem: 1 });
            expect(r.corpo.itens).toEqual([{ tipo: "projeto", projeto: { codigo: "p-sig", nome: "Projeto Secreto" }, quantidade: 1 }]);
            const texto = JSON.stringify(r.corpo);
            expect(texto).not.toContain("Título secreto");
            expect(texto).not.toContain("t-sig");
        });

        it("diretor: linha da tarefa com título, prazo e projeto", async () => {
            const r = await servidor.chamar("get", "/ocupacao/usr-ivo", { usuario: diretor });
            expect(r.corpo.itens).toEqual([
                {
                    tipo: "tarefa",
                    codigo: "t-sig",
                    titulo: "Título secreto",
                    dataFim: iso(dia),
                    status: "pendente",
                    atrasada: false,
                    projeto: { codigo: "p-sig", nome: "Projeto Secreto" },
                },
            ]);
            expect(r.corpo.de).toBe(iso(new Date(dia.getTime() - ((dia.getUTCDay() + 6) % 7) * UM_DIA)));
        });
    });

    it("gravar tarefa não devolve mais avisosOcupacao", async () => {
        const r = await servidor.chamar("post", "/tarefas", {
            usuario: diretor,
            corpo: {
                codigoProjeto: "p-nor",
                titulo: "Relatório",
                dataInicio: iso(dia),
                dataFim: iso(dia),
                prioridade: "P2",
                codigosResponsaveis: [assessor.codigo],
            },
        });
        expect(r.status).toBe(200);
        expect(r.corpo).not.toHaveProperty("avisosOcupacao");
        expect(r.corpo).not.toHaveProperty("dificuldade");
    });
});
