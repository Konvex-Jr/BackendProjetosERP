import Usuario from "../../source/domain/entity/Usuario";
import Area from "../../source/domain/entity/Area";
import { novoGeral } from "../../source/domain/entity/ProjetoGeral";
import Projeto from "../../source/domain/entity/Projeto";
import { criarContexto, criarTarefa, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 33a: GET e PUT /projetos/:codigo/fases. */
describe("Fases do projeto", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lider: Usuario;
    let deFora: Usuario;
    let projeto: Projeto;

    beforeEach(async () => {
        ctx = await criarContexto();
        const usuarios = ctx.factory.criarUsuarioRepository();
        const novo = async (nome: string, codigo: string) => {
            const u = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo), "membro");
            await usuarios.criar(u);
            return u;
        };
        lider = await novo("Lia", "usr-lia");
        deFora = await novo("Fábio", "usr-fabio");
        const projetos = ctx.factory.criarProjetoRepository();
        projeto = await projetos.criar(
            new Projeto("Normal", "d", dataInicio, dataFim, undefined, [ctx.membro, lider], "proj-nor", { lider }),
        );
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const gravar = (usuario: Usuario, fases: unknown, codigo = "proj-nor") =>
        servidor.chamar("put", `/projetos/${codigo}/fases`, { usuario, corpo: { fases } });
    const ler = (usuario: Usuario, codigo = "proj-nor") => servidor.chamar("get", `/projetos/${codigo}/fases`, { usuario });

    it("cria duas fases e reordena: a ordem segue a lista", async () => {
        const r = await gravar(lider, [
            { nome: "Descoberta", cor: "azul" },
            { nome: "Entrega", entrega: "Site no ar", cor: "verde" },
        ]);
        expect(r.status).toBe(200);
        expect(r.corpo.map((f: any) => [f.nome, f.ordem])).toEqual([
            ["Descoberta", 0],
            ["Entrega", 1],
        ]);
        const [a, b] = r.corpo;
        const r2 = await gravar(ctx.gerente, [b, { ...a, nome: "Descoberta 2" }]);
        expect(r2.status).toBe(200);
        const lido = await ler(ctx.membro);
        expect(lido.status).toBe(200);
        expect(lido.corpo.map((f: any) => [f.codigo, f.nome, f.ordem])).toEqual([
            [b.codigo, "Entrega", 0],
            [a.codigo, "Descoberta 2", 1],
        ]);
    });

    it("excluir fase com tarefa deixa a tarefa sem fase", async () => {
        const r = await gravar(lider, [{ nome: "Única", cor: "azul" }]);
        const t = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-fase");
        const repo = ctx.factory.criarTarefaRepository();
        await repo.editar(t.comCronograma({ ...t.cronograma, codigoFase: r.corpo[0].codigo }));
        expect((await gravar(lider, [])).status).toBe(200);
        expect((await repo.buscarPorCodigo(t.codigo))!.codigoFase).toBeNull();
    });

    it("código desconhecido: 409 CRONOGRAMA_MUDOU", async () => {
        const r = await gravar(lider, [{ codigo: "00000000-0000-4000-8000-000000000000", nome: "X", cor: "azul" }]);
        expect([r.status, r.corpo.codigo]).toEqual([409, "CRONOGRAMA_MUDOU"]);
    });

    it("tela que não viu uma fase criada por outra pessoa: 409 CRONOGRAMA_MUDOU e a fase continua", async () => {
        const a = (await gravar(lider, [{ nome: "A", cor: "azul" }])).corpo[0];
        // A tela da gestão carregou só a fase A; a líder cria B; a gestão grava sem B.
        const b = (await gravar(lider, [a, { nome: "B", cor: "verde" }])).corpo[1];
        const r = await servidor.chamar("put", "/projetos/proj-nor/fases", {
            usuario: ctx.gerente,
            corpo: { fases: [{ ...a, nome: "A2" }], conhecidas: [a.codigo] },
        });
        expect([r.status, r.corpo.codigo]).toEqual([409, "CRONOGRAMA_MUDOU"]);
        expect((await ler(ctx.membro)).corpo.map((f: any) => f.codigo)).toEqual([a.codigo, b.codigo]);
        // Com a lista certa, grava.
        const ok = await servidor.chamar("put", "/projetos/proj-nor/fases", {
            usuario: ctx.gerente,
            corpo: { fases: [{ ...a, nome: "A2" }], conhecidas: [a.codigo, b.codigo] },
        });
        expect(ok.status).toBe(200);
    });

    it("conhecidas fora do formato: 400 FASES_INVALIDAS", async () => {
        const r = await servidor.chamar("put", "/projetos/proj-nor/fases", { usuario: lider, corpo: { fases: [], conhecidas: "x" } });
        expect([r.status, r.corpo.codigo]).toEqual([400, "FASES_INVALIDAS"]);
    });

    it('nomes "Agenda" e "agenda": 400 FASE_NOME_REPETIDO', async () => {
        const r = await gravar(lider, [
            { nome: "Agenda", cor: "azul" },
            { nome: " agenda ", cor: "verde" },
        ]);
        expect([r.status, r.corpo.codigo]).toEqual([400, "FASE_NOME_REPETIDO"]);
    });

    it("lista fora do formato: 400 FASES_INVALIDAS; nome vazio: 400", async () => {
        const r = await servidor.chamar("put", "/projetos/proj-nor/fases", { usuario: lider, corpo: { fases: "x" } });
        expect([r.status, r.corpo.codigo]).toEqual([400, "FASES_INVALIDAS"]);
        expect((await gravar(lider, [{ nome: " ", cor: "azul" }])).status).toBe(400);
    });

    it("projeto geral: 400 PROJETO_GERAL_FIXO", async () => {
        const area = await ctx.factory.criarAreaRepository().criar(new Area("Jurídico", null, true, "area-jur"));
        const geral = await ctx.factory.criarProjetoRepository().criar(novoGeral(area, dataInicio));
        const r = await gravar(ctx.gerente, [{ nome: "F", cor: "azul" }], geral.codigo);
        expect([r.status, r.corpo.codigo]).toEqual([400, "PROJETO_GERAL_FIXO"]);
    });

    it("membro da equipe que não lidera: PUT 403, GET 200; fora da equipe: GET e PUT 403; sem login 401; projeto inexistente 404", async () => {
        expect((await gravar(ctx.membro, [])).status).toBe(403);
        expect((await ler(ctx.membro)).status).toBe(200);
        const fora = await ler(deFora);
        expect([fora.status, fora.corpo.codigo]).toEqual([403, "PROJETO_SEM_ACESSO"]);
        expect((await gravar(deFora, [])).status).toBe(403);
        expect((await servidor.chamar("get", "/projetos/proj-nor/fases")).status).toBe(401);
        expect((await ler(ctx.gerente, "nao-existe")).status).toBe(404);
    });
});
