/**
 * Integração das tarefas contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";
import Projeto from "../../source/domain/entity/Projeto";
import Tarefa from "../../source/domain/entity/Tarefa";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import Cargo from "../../source/domain/entity/Cargo";
import FaseProjeto from "../../source/domain/entity/FaseProjeto";
import CriarTarefa from "../../source/useCases/tarefas/CriarTarefa";
import EditarTarefa from "../../source/useCases/tarefas/EditarTarefa";
import { Papel, comPapel } from "../papel";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("tarefas contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    test("responsável que saiu da equipe não impede listar, abrir nem editar a tarefa", async () => {
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const pessoa = comPapel(
            new Usuario(
                "Saiu do Projeto",
                `saiu-${crypto.randomUUID()}@teste.com`,
                true,
                "hash",
                new SenioridadeUsuario("pleno", "Pleno", 75),
            ),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Projeto", "Descrição", inicio, fim, undefined, [pessoa], crypto.randomUUID()));
        const tarefas = factory.criarTarefaRepository();
        const tarefa = await tarefas.criar(new Tarefa(projeto, "Tarefa", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [pessoa], []));
        // A pessoa sai do projeto, mas continua responsável pela tarefa.
        await pool.query("UPDATE projeto_membros SET data_saida = data_entrada WHERE projeto_codigo = $1", [projeto.codigo]);

        const lista = await tarefas.listar();
        expect(lista.map((t) => t.codigo)).toContain(tarefa.codigo);
        const aberta = await tarefas.buscarPorCodigo(tarefa.codigo);
        expect(aberta?.responsaveis.map((r) => r.codigo)).toEqual([pessoa.codigo]);

        const editada = await new EditarTarefa(factory).execute({
            codigo: tarefa.codigo,
            titulo: "Tarefa editada",
            dataInicio: inicio,
            dataFim: fim,
            status: StatusTarefa.CONCLUIDA,
            descricao: null,
            codigosResponsaveis: [pessoa.codigo],
            quem: pessoa,
        });
        expect(editada.titulo).toBe("Tarefa editada");
        expect(editada.responsaveis.map((r) => r.codigo)).toEqual([pessoa.codigo]);
    });

    test("sessão 32a: posição na coluna — nova no fim, posicionar renumera, mudar de coluna vai ao fim, antesDe fora = 409", async () => {
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Quadro", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));
        const tarefas = factory.criarTarefaRepository();
        const nova = (titulo: string) =>
            tarefas.criar(new Tarefa(projeto, titulo, inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], []));
        const a = await nova("A");
        const b = await nova("B");
        const c = await nova("C");
        const titulos = async (papel: string) =>
            (await tarefas.listarPorProjeto(projeto.codigo)).filter((t) => t.coluna.papel === papel).map((t) => t.titulo);
        expect(await titulos("entrada")).toEqual(["A", "B", "C"]);
        await tarefas.posicionar(c.codigo, a.codigo);
        expect(await titulos("entrada")).toEqual(["C", "A", "B"]);
        await tarefas.posicionar(c.codigo, null);
        expect(await titulos("entrada")).toEqual(["A", "B", "C"]);
        const fazendo = projeto.colunas.find((x) => x.papel === "meio")!;
        await tarefas.editar(b.naColuna(fazendo, inicio, null));
        await tarefas.editar(a.naColuna(fazendo, inicio, null));
        expect(await titulos("meio")).toEqual(["B", "A"]);
        await expect(tarefas.posicionar(c.codigo, b.codigo)).rejects.toMatchObject({ codigo: "QUADRO_MUDOU", codigoHttp: 409 });
    });

    test("sessão 32b: criar e mover gravam o histórico no banco, que sobrevive à tarefa apagada", async () => {
        const { default: MoverTarefa } = await import("../../source/useCases/tarefas/MoverTarefa");
        const { registrarMudanca } = await import("../../source/useCases/tarefas/HistoricoTarefa");
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Histórico", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));
        const t = await factory
            .criarTarefaRepository()
            .criar(new Tarefa(projeto, "Com histórico", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], []));
        await registrarMudanca(factory, null, t, null);
        const fazendo = projeto.colunas.find((x) => x.papel === "meio")!;
        const regras = { reordenar: true, mudarStatus: true, aprovar: true, concluiDireto: true, retirar: false } as never;
        await new MoverTarefa(factory).execute(t.codigo, fazendo.codigo, regras, { hoje: inicio });
        const eventos = await factory.criarTarefaEventoRepository().listarPorTarefa(t.codigo);
        expect(eventos.map((e) => [e.tipo, e.titulo, e.codigoProjeto])).toEqual([
            ["criada", "Com histórico", projeto.codigo],
            ["movida", "Com histórico", projeto.codigo],
        ]);
        expect(eventos[1].dados).toEqual({ colunaDe: t.coluna.codigo, colunaPara: fazendo.codigo });
        await factory.criarTarefaRepository().excluir(t.codigo);
        const { rows } = await pool.query("SELECT tarefa_codigo FROM tarefa_eventos WHERE titulo = 'Com histórico'");
        expect(rows).toEqual([{ tarefa_codigo: null }, { tarefa_codigo: null }]);
    });

    test("sessão 32b: lixeira no banco esconde, lista, restaura no fim da coluna e a purga apaga de vez", async () => {
        const { default: LixeiraTarefas } = await import("../../source/useCases/tarefas/LixeiraTarefas");
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Lixeira", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));
        const repo = factory.criarTarefaRepository();
        const nova = (titulo: string) =>
            repo.criar(new Tarefa(projeto, titulo, inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], []));
        const a = await nova("A");
        await nova("B");
        const pessoa = comPapel(
            new Usuario("Quem exclui", `${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        const quando = new Date("2026-11-01T12:00:00.000Z");
        await repo.moverParaLixeira(a.codigo, pessoa.codigo, quando);
        expect(await repo.buscarPorCodigo(a.codigo)).toBeNull();
        expect((await repo.listarPorProjeto(projeto.codigo)).map((t) => t.titulo)).toEqual(["B"]);
        expect((await repo.listarPorProjeto(projeto.codigo, { comLixeira: true })).map((t) => t.titulo).sort()).toEqual(["A", "B"]);
        expect((await repo.contarPorProjetos([projeto.codigo], inicio)).get(projeto.codigo)?.total).toBe(1);
        const lixeira = await repo.listarLixeira(projeto.codigo);
        expect(lixeira.map((i) => [i.tarefa.titulo, i.excluidaEm.toISOString(), i.codigoExcluidaPor])).toEqual([
            ["A", quando.toISOString(), pessoa.codigo],
        ]);
        await repo.restaurar(a.codigo);
        expect((await repo.listarPorProjeto(projeto.codigo)).map((t) => t.titulo)).toEqual(["B", "A"]);
        await repo.moverParaLixeira(a.codigo, pessoa.codigo, quando);
        const resultado = await new LixeiraTarefas(factory).purgar(new Date("2026-11-09T12:00:00.000Z"));
        expect(resultado.falhas).toBe(0);
        expect(await repo.listarCodigosPorProjeto(projeto.codigo)).toHaveLength(1);
        expect(await repo.buscarNaLixeira(a.codigo)).toBeNull();
    });

    test("sessão 32b/33a: várias predecessoras; a da lixeira some da leitura e o vínculo volta com ela", async () => {
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Dependência", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));
        const repo = factory.criarTarefaRepository();
        const nova = (titulo: string) =>
            repo.criar(new Tarefa(projeto, titulo, inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], []));
        const a = await nova("A");
        const b = await nova("B");
        const c = await nova("C");
        await repo.editar(b.comDependencias([a.codigo, c.codigo]));
        expect([...(await repo.buscarPorCodigo(b.codigo))!.dependeDe].sort()).toEqual([a.codigo, c.codigo].sort());
        const pessoa = comPapel(
            new Usuario("Quem exclui 2", `${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        await repo.moverParaLixeira(a.codigo, pessoa.codigo, new Date());
        const lida = (await repo.buscarPorCodigo(b.codigo))!;
        expect(lida.dependeDe).toEqual([c.codigo]);
        await new EditarTarefa(factory).execute({
            codigo: b.codigo,
            titulo: "B editada",
            dataInicio: inicio,
            dataFim: fim,
            status: StatusTarefa.PENDENTE,
            codigosResponsaveis: [],
            codigosDependencias: lida.dependeDe,
        });
        await repo.restaurar(a.codigo);
        expect([...(await repo.buscarPorCodigo(b.codigo))!.dependeDe].sort()).toEqual([a.codigo, c.codigo].sort());
        // Tirar uma predecessora ativa apaga só esse vínculo.
        await repo.editar((await repo.buscarPorCodigo(b.codigo))!.comDependencias([a.codigo]));
        expect((await repo.buscarPorCodigo(b.codigo))!.dependeDe).toEqual([a.codigo]);
    });

    test("sessão 33a: fase, pronto quando e horas gravam e leem; substituir fases solta as tarefas da fase que saiu", async () => {
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Cronograma", "Descrição", inicio, fim, undefined, [], crypto.randomUUID()));
        const fases = factory.criarFaseProjetoRepository();
        const f1 = new FaseProjeto("Descoberta", "Escopo fechado", "azul", 0);
        const f2 = new FaseProjeto("Entrega", null, "verde", 1);
        await fases.substituir(projeto.codigo, [f1, f2]);
        expect((await fases.listarDoProjeto(projeto.codigo)).map((f) => [f.nome, f.entrega, f.cor, f.ordem])).toEqual([
            ["Descoberta", "Escopo fechado", "azul", 0],
            ["Entrega", null, "verde", 1],
        ]);
        const repo = factory.criarTarefaRepository();
        const t = await repo.criar(
            new Tarefa(projeto, "T", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [], [], undefined, null, null, null, {
                codigoFase: f1.codigo,
                prontoQuando: "Escopo assinado",
                horasEstimadas: 12.5,
            }),
        );
        const lida = (await repo.buscarPorCodigo(t.codigo))!;
        expect([lida.codigoFase, lida.prontoQuando, lida.horasEstimadas]).toEqual([f1.codigo, "Escopo assinado", 12.5]);
        // Renomeia e reordena: a fase 2 vem antes e a 1 sai; a tarefa da 1 fica sem fase.
        await fases.substituir(projeto.codigo, [new FaseProjeto("Entrega final", null, "roxo", 0, f2.codigo)]);
        expect((await fases.listarDoProjeto(projeto.codigo)).map((f) => [f.codigo, f.nome, f.ordem])).toEqual([
            [f2.codigo, "Entrega final", 0],
        ]);
        expect((await repo.buscarPorCodigo(t.codigo))!.codigoFase).toBeNull();
    });

    test("checklist: responsável do item grava e lê; marcar na hora; PUT não desfaz a marcação", async () => {
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const pessoa = comPapel(
            new Usuario("Item", `item-${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Projeto Item", "Descrição", inicio, fim, undefined, [pessoa], crypto.randomUUID()));
        const tarefas = factory.criarTarefaRepository();
        const criada = await new CriarTarefa(factory).execute({
            codigoProjeto: projeto.codigo,
            titulo: "Com itens",
            dataInicio: inicio,
            dataFim: fim,
            codigosResponsaveis: [pessoa.codigo],
            checklist: [
                { texto: "Meu", feito: false, codigoResponsavel: pessoa.codigo },
                { texto: "De ninguém", feito: true },
            ],
        });
        const lida = (await tarefas.buscarPorCodigo(criada.codigo))!;
        expect(lida.checklist.map((i) => [i.texto, i.feito, i.responsavel?.codigo ?? null])).toEqual([
            ["Meu", false, pessoa.codigo],
            ["De ninguém", true, null],
        ]);
        expect(await tarefas.marcarItem(criada.codigo, lida.checklist[0].codigo, true)).toBe(true);
        expect(await tarefas.marcarItem(criada.codigo, crypto.randomUUID(), true)).toBe(false);
        const editada = await new EditarTarefa(factory).execute({
            codigo: criada.codigo,
            titulo: "Com itens",
            dataInicio: inicio,
            dataFim: fim,
            status: StatusTarefa.PENDENTE,
            codigosResponsaveis: [pessoa.codigo],
            checklist: lida.checklist.map((i) => ({ codigo: i.codigo, texto: i.texto, feito: false, codigoResponsavel: pessoa.codigo })),
        });
        expect(editada.checklist.map((i) => i.feito)).toEqual([true, true]);
        expect((await tarefas.buscarPorCodigo(criada.codigo))!.checklist.map((i) => i.feito)).toEqual([true, true]);
    });

    test("GET /tarefas pelo banco: tarefa de projeto sigiloso só para quem tem acesso completo", async () => {
        const { subirServidor } = await import("../http/servidorTeste");
        const inicio = new Date("2026-10-12T00:00:00.000Z");
        const fim = new Date("2026-10-30T00:00:00.000Z");
        const criar = async (nome: string, perfil: Papel) => {
            const u = comPapel(
                new Usuario(nome, `${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
                perfil,
            );
            await factory.criarUsuarioRepository().criar(u);
            return u;
        };
        const equipe = await criar("Equipe Sigilo", "membro");
        const gerenteFora = await criar("Gerente Fora", "gerenteDaArea");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Sigiloso", "Descrição", inicio, fim, undefined, [equipe], crypto.randomUUID(), { criadoPor: null }));
        const tarefa = await factory
            .criarTarefaRepository()
            .criar(new Tarefa(projeto, "Segredo", inicio, fim, StatusTarefa.PENDENTE, null, null, [], [equipe], []));
        const servidor = await subirServidor(factory);
        try {
            const doGerente = await servidor.chamar("get", "/tarefas", { usuario: gerenteFora });
            expect(doGerente.status).toBe(200);
            expect(doGerente.corpo.map((t: any) => t.codigo)).not.toContain(tarefa.codigo);
            const daEquipe = await servidor.chamar("get", "/tarefas", { usuario: equipe });
            expect(daEquipe.corpo.map((t: any) => t.codigo)).toContain(tarefa.codigo);
            // Sessão 27a: o gerente fora do sigiloso recebe o mesmo 404 da tarefa inexistente (antes, 403).
            expect((await servidor.chamar("get", `/tarefas/${tarefa.codigo}/comentarios`, { usuario: gerenteFora })).status).toBe(404);
        } finally {
            await servidor.fechar();
        }
    });

    test("contarPorProjetos conta total, concluídas, atrasadas e da semana (hoje = quarta 18/11)", async () => {
        const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
        const pessoa = comPapel(
            new Usuario(
                "Conta Tarefas",
                `conta-${crypto.randomUUID()}@teste.com`,
                true,
                "hash",
                new SenioridadeUsuario("pleno", "Pleno", 75),
            ),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(pessoa);
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Contagem", "Descrição", dia("2026-11-01"), dia("2026-12-30"), undefined, [pessoa], crypto.randomUUID()));
        const tarefas = factory.criarTarefaRepository();
        const nova = (fim: string, status: StatusTarefa) =>
            tarefas.criar(
                new Tarefa(
                    projeto,
                    "T",
                    dia("2026-11-01"),
                    dia(fim),
                    status,
                    null,
                    status === StatusTarefa.CONCLUIDA ? dia(fim) : null,
                    [],
                    [pessoa],
                    [],
                ),
            );
        await nova("2026-11-17", StatusTarefa.PENDENTE);
        await nova("2026-11-22", StatusTarefa.PENDENTE);
        await nova("2026-11-23", StatusTarefa.PENDENTE);
        await nova("2026-11-10", StatusTarefa.CONCLUIDA);

        const mapa = await tarefas.contarPorProjetos([projeto.codigo, "sem-tarefas"], dia("2026-11-18"));
        expect(mapa.get(projeto.codigo)).toEqual({ total: 4, concluidas: 1, atrasadas: 1, semana: 1 });
        expect(mapa.get("sem-tarefas")).toEqual({ total: 0, concluidas: 0, atrasadas: 0, semana: 0 });
    });

    test("ocupação pelo banco: GET /ocupacao com contagens e detalhe sem título de quem não abre o projeto", async () => {
        const { subirServidor } = await import("../http/servidorTeste");
        const { hoje } = await import("../../source/shared/datas");
        const Area = (await import("../../source/domain/entity/Area")).default;
        const PeriodoArea = (await import("../../source/domain/entity/PeriodoArea")).default;
        const dia = hoje();
        const inicio = new Date(dia.getTime() - 30 * 86_400_000);
        const fim = new Date(dia.getTime() + 60 * 86_400_000);
        const criar = async (nome: string, perfil: Papel) => {
            const u = comPapel(
                new Usuario(nome, `${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
                perfil,
            );
            await factory.criarUsuarioRepository().criar(u);
            return u;
        };
        const assessor = await criar("Assessor Ocupado", "membro");
        const fora = await criar("Membro Fora", "membro");
        const gerente = await criar("Gerente Ocupação", "gerenteDaArea");
        const area = await factory.criarAreaRepository().criar(new Area(`Área ${crypto.randomUUID()}`));
        const cargo = await factory.criarCargoRepository().criar(new Cargo(`Assessor ${crypto.randomUUID()}`, true, undefined, false));
        await factory.criarPeriodoAreaRepository().criar(new PeriodoArea(assessor.codigo, area, cargo, inicio, null, null));
        const projetos = factory.criarProjetoRepository();
        const sigiloso = await projetos.criar(
            new Projeto("Sigiloso Ocupação", "d", inicio, fim, undefined, [assessor], crypto.randomUUID(), { criadoPor: null }),
        );
        await projetos.criar(new Projeto("Normal Ocupação", "d", inicio, fim, undefined, [assessor], crypto.randomUUID()));
        await factory
            .criarTarefaRepository()
            .criar(
                new Tarefa(
                    sigiloso,
                    "Segredo da ocupação",
                    dia,
                    dia,
                    StatusTarefa.PENDENTE,
                    null,
                    null,
                    [],
                    [assessor],
                    [],
                    undefined,
                    null,
                    null,
                    null,
                ),
            );
        // 33d: concluída não conta e nem é lida pela ocupação.
        const concluida = await factory
            .criarTarefaRepository()
            .criar(new Tarefa(sigiloso, "Já feita", dia, dia, StatusTarefa.CONCLUIDA, null, dia, [], [assessor], []));
        const tarefas = factory.criarTarefaRepository();
        const codigos = async (opcoes?: { semConcluidas?: boolean }) =>
            (await tarefas.listarPorResponsavel(assessor.codigo, opcoes)).map((t) => t.codigo);
        expect(await codigos()).toContain(concluida.codigo);
        expect(await codigos({ semConcluidas: true })).not.toContain(concluida.codigo);
        expect((await tarefas.listar({ semConcluidas: true })).some((t) => t.codigo === concluida.codigo)).toBe(false);
        expect((await tarefas.listar()).some((t) => t.codigo === concluida.codigo)).toBe(true);
        const servidor = await subirServidor(factory);
        try {
            const todas = await servidor.chamar("get", "/ocupacao", { usuario: fora });
            expect(todas.status).toBe(200);
            expect(todas.corpo.find((p: any) => p.codigoUsuario === assessor.codigo)).toEqual({
                codigoUsuario: assessor.codigo,
                nome: "Assessor Ocupado",
                abertas: 1,
                vencem: 1,
                atrasadas: 0,
                emAnalise: 0,
                projetos: 2,
            });
            const detalhe = await servidor.chamar("get", `/ocupacao/${assessor.codigo}`, { usuario: fora });
            // Sessão 27b: quem está fora também vê o nome do projeto (sem o título da tarefa).
            expect(detalhe.corpo.itens).toEqual([
                { tipo: "projeto", projeto: { codigo: sigiloso.codigo, nome: "Sigiloso Ocupação" }, quantidade: 1 },
            ]);
            expect(JSON.stringify(detalhe.corpo)).not.toContain("Segredo");
            const doGerente = await servidor.chamar("get", `/ocupacao/${assessor.codigo}`, { usuario: gerente });
            expect(doGerente.corpo.itens).toEqual([
                { tipo: "projeto", projeto: { codigo: sigiloso.codigo, nome: "Sigiloso Ocupação" }, quantidade: 1 },
            ]);
        } finally {
            await servidor.fechar();
        }
    });
    test("avisos pelo banco: tarefa recebida na criação e na edição, capacitação nova para ativos na EJ", async () => {
        const { subirServidor } = await import("../http/servidorTeste");
        const { hoje } = await import("../../source/shared/datas");
        const dia = hoje();
        const inicio = new Date(dia.getTime() - 30 * 86_400_000);
        const fim = new Date(dia.getTime() + 60 * 86_400_000);
        const criar = async (nome: string, perfil: Papel) => {
            const u = comPapel(
                new Usuario(nome, `${crypto.randomUUID()}@teste.com`, true, "hash", new SenioridadeUsuario("pleno", "Pleno", 75)),
                perfil,
            );
            await factory.criarUsuarioRepository().criar(u);
            return u;
        };
        const alvo = await criar("Alvo do Aviso", "membro");
        const autor = await criar("Autor do Aviso", "diretor");
        const projeto = await factory
            .criarProjetoRepository()
            .criar(new Projeto("Projeto Avisos", "d", inicio, fim, undefined, [alvo], crypto.randomUUID()));
        const servidor = await subirServidor(factory);
        try {
            const dataTarefa = dia.toISOString().slice(0, 10);
            const corpo = {
                codigoProjeto: projeto.codigo,
                titulo: "Com aviso",
                dataInicio: dataTarefa,
                dataFim: dataTarefa,
                prioridade: "P2",
                codigosResponsaveis: [alvo.codigo],
                status: "pendente",
            };
            const criada = await servidor.chamar("post", "/tarefas", { usuario: autor, corpo });
            expect(criada.status).toBe(200);
            const linhas = async () =>
                (
                    await pool.query("SELECT autor_codigo FROM avisos WHERE usuario_codigo = $1 AND tarefa_codigo = $2", [
                        alvo.codigo,
                        criada.corpo.codigo,
                    ])
                ).rows;
            expect(await linhas()).toEqual([{ autor_codigo: autor.codigo }]);
            const editada = await servidor.chamar("put", `/tarefas/${criada.corpo.codigo}`, { usuario: autor, corpo });
            expect(editada.status).toBe(200);
            expect(await linhas()).toHaveLength(1);

            const cap = await servidor.chamar("post", "/capacitacoes", {
                usuario: autor,
                corpo: {
                    titulo: "Capacitação com aviso",
                    data: "2099-01-10",
                    hora: "18:00",
                    codigoInstrutor: autor.codigo,
                    vagas: 5,
                    tipo: "computacao",
                    sala: "X",
                },
            });
            expect(cap.status).toBe(200);
            const esperado = (
                await pool.query("SELECT count(*)::int AS n FROM usuarios WHERE status IN ('ativo','trainee') AND codigo <> $1", [
                    autor.codigo,
                ])
            ).rows[0].n;
            const gravados = await pool.query("SELECT usuario_codigo FROM avisos WHERE capacitacao_codigo = $1", [cap.corpo.codigo]);
            expect(gravados.rows).toHaveLength(esperado);
            expect(gravados.rows.map((r: any) => r.usuario_codigo)).toContain(alvo.codigo);
            expect(gravados.rows.map((r: any) => r.usuario_codigo)).not.toContain(autor.codigo);
        } finally {
            await servidor.fechar();
        }
    });
});
