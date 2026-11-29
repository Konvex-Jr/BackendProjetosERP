import Usuario from "../../source/domain/entity/Usuario";
import Projeto from "../../source/domain/entity/Projeto";
import { hoje } from "../../source/shared/datas";
import { criarContexto, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Sessão 32b: excluir manda para a lixeira (7 dias), que some de tudo; restaurar volta para a coluna. */
describe("Lixeira de tarefas (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lia: Usuario; // líder: aprova
    let bia: Usuario;
    let col: Record<string, string>;
    const dia = hoje();
    const corpo = (extra: object = {}) => ({
        codigoProjeto: "proj-time",
        titulo: "Para excluir",
        dataInicio: iso(dia),
        dataFim: iso(dia),
        prioridade: "P2",
        codigosResponsaveis: [bia.codigo],
        ...extra,
    });
    const criar = async (autor: Usuario = ctx.membro, extra: object = {}) =>
        (await servidor.chamar("post", "/tarefas", { usuario: autor, corpo: corpo(extra) })).corpo;
    const excluir = (codigo: string, usuario: Usuario = ctx.membro) => servidor.chamar("delete", `/tarefas/${codigo}`, { usuario });
    const lixeira = (usuario: Usuario = ctx.membro) => servidor.chamar("get", "/projetos/proj-time/lixeira", { usuario });

    beforeEach(async () => {
        ctx = await criarContexto();
        lia = comPapel(new Usuario("Lia", "lia@konvex.com.br", true, "x", ctx.senioridade, "usr-lia"), "membro");
        bia = comPapel(new Usuario("Bia", "bia@konvex.com.br", true, "x", ctx.senioridade, "usr-bia"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(lia);
        await ctx.factory.criarUsuarioRepository().criar(bia);
        const inicio = new Date(dia.getTime() - 30 * 86_400_000);
        const fim = new Date(dia.getTime() + 60 * 86_400_000);
        const projeto = await ctx.factory
            .criarProjetoRepository()
            .criar(
                new Projeto(
                    "Time",
                    "d",
                    inicio < dataInicio ? inicio : dataInicio,
                    fim > dataFim ? fim : dataFim,
                    undefined,
                    [ctx.membro, lia, bia],
                    "proj-time",
                    { lider: lia },
                ),
            );
        col = Object.fromEntries(projeto.colunas.map((c) => [c.nome, c.codigo]));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("tarefa excluída some das listas, das contagens, da agenda, dos avisos e das rotas dela", async () => {
        const t = await criar();
        const r = await excluir(t.codigo);
        expect(r.status).toBe(200);
        expect(r.corpo.ok).toBe(true);
        expect(new Date(r.corpo.ate).getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);

        const codigos = async (url: string, usuario: Usuario = bia) =>
            ((await servidor.chamar("get", url, { usuario })).corpo as any[]).map((x: any) => x.codigo);
        expect(await codigos("/tarefas?codigoProjeto=proj-time")).not.toContain(t.codigo);
        expect(await codigos("/tarefas?minhas=true")).not.toContain(t.codigo);
        for (const rota of ["comentarios", "anexos", "historico"]) {
            expect((await servidor.chamar("get", `/tarefas/${t.codigo}/${rota}`, { usuario: bia })).status).toBe(404);
        }
        const avisos = (await servidor.chamar("get", "/avisos", { usuario: bia })).corpo;
        expect(avisos.naoLidos).toBe(0);
        expect(JSON.stringify(avisos)).not.toContain(t.codigo);
        const agenda = await servidor.chamar("get", `/agenda?de=${iso(dia)}&ate=${iso(dia)}`, { usuario: bia });
        expect(JSON.stringify(agenda.corpo)).not.toContain(t.codigo);
        const ocupacao = (await servidor.chamar("get", `/ocupacao/${bia.codigo}`, { usuario: bia })).corpo;
        expect(ocupacao.contagem.abertas).toBe(0);
        const projeto = (await servidor.chamar("get", "/projetos/proj-time", { usuario: bia })).corpo;
        expect(projeto.tarefas.total).toBe(0);
        const perfil = await servidor.chamar("get", `/usuarios/${bia.codigo}/perfil`, { usuario: bia });
        expect(JSON.stringify(perfil.corpo)).not.toContain(t.codigo);
    });

    it("lixeira do projeto lista quem excluiu, quando, até quando e se pode restaurar", async () => {
        const t = await criar();
        await excluir(t.codigo);
        const r = await lixeira();
        expect(r.status).toBe(200);
        expect(r.corpo).toHaveLength(1);
        expect(r.corpo[0]).toMatchObject({
            codigo: t.codigo,
            titulo: "Para excluir",
            excluidaPor: { codigo: ctx.membro.codigo, nome: ctx.membro.nome },
            podeRestaurar: true,
        });
        expect(new Date(r.corpo[0].ate).getTime() - new Date(r.corpo[0].excluidaEm).getTime()).toBe(7 * 86_400_000);
        // Bia não criou nem excluiu: não restaura.
        expect((await lixeira(bia)).corpo[0].podeRestaurar).toBe(false);
    });

    it("lixeira de projeto que a pessoa não abre: 403", async () => {
        const fora = comPapel(new Usuario("Fê", "fe@konvex.com.br", true, "x", ctx.senioridade, "usr-fe"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(fora);
        const r = await lixeira(fora);
        expect(r.status).toBe(403);
        expect(r.corpo.codigo).toBe("PROJETO_SEM_ACESSO");
    });

    it("concluída não vai para a lixeira: 409 TAREFA_CONCLUIDA_NAO_EXCLUI; em análise vai", async () => {
        const concluida = await criar();
        const movida = await servidor.chamar("patch", `/tarefas/${concluida.codigo}/coluna`, {
            usuario: lia,
            corpo: { codigoColuna: col["Concluído"] },
        });
        expect(movida.corpo.status).toBe("concluida");
        const r = await excluir(concluida.codigo, lia);
        expect(r.status).toBe(409);
        expect(r.corpo.codigo).toBe("TAREFA_CONCLUIDA_NAO_EXCLUI");
        const analise = await criar(ctx.membro, { codigoColuna: col["Concluído"] });
        expect(analise.status).toBe("analise");
        expect((await excluir(analise.codigo)).status).toBe(200);
    });

    it("restaurar: quem excluiu traz de volta para a mesma coluna, no fim, com o evento restaurada", async () => {
        const t = await criar(ctx.membro, { codigoColuna: col["Fazendo"] });
        await criar(ctx.membro, { codigoColuna: col["Fazendo"], titulo: "Outra" });
        await excluir(t.codigo);
        const r = await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: ctx.membro });
        expect(r.status).toBe(200);
        expect(r.corpo.coluna.codigo).toBe(col["Fazendo"]);
        const fazendo = ((await servidor.chamar("get", "/tarefas?codigoProjeto=proj-time", { usuario: ctx.membro })).corpo as any[])
            .filter((x) => x.coluna.codigo === col["Fazendo"])
            .map((x) => x.titulo);
        expect(fazendo).toEqual(["Outra", "Para excluir"]);
        const historico = (await servidor.chamar("get", `/tarefas/${t.codigo}/historico`, { usuario: ctx.membro })).corpo;
        expect(historico.map((e: any) => e.tipo)).toEqual(["criada", "excluida", "restaurada"]);
        expect((await lixeira()).corpo).toEqual([]);
    });

    it("restaurar: quem não pode editar a tarefa nem a excluiu recebe 403; fora da lixeira 404", async () => {
        const t = await criar();
        await excluir(t.codigo);
        expect((await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: bia })).status).toBe(403);
        expect((await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: lia })).status).toBe(200);
        expect((await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: lia })).status).toBe(404);
    });

    it("coluna excluída com tarefa só na lixeira: a tarefa vai para o destino e volta nele", async () => {
        const projeto = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-time"))!;
        const colunas = projeto.colunas.map((c) => ({ codigo: c.codigo, nome: c.nome, cor: c.cor, papel: c.papel }));
        const t = await criar(ctx.membro, { codigoColuna: col["Fazendo"] });
        await excluir(t.codigo);
        const r = await servidor.chamar("put", "/projetos/proj-time/colunas", {
            usuario: lia,
            corpo: { colunas: colunas.filter((c) => c.nome !== "Fazendo"), destinos: { [col["Fazendo"]]: col["A fazer"] } },
        });
        expect(r.status).toBe(200);
        const restaurada = await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: ctx.membro });
        expect(restaurada.corpo.coluna.codigo).toBe(col["A fazer"]);
    });

    it("esvaziar: apaga de vez só as que a pessoa pode restaurar; as outras ficam", async () => {
        const daBia = await criar(bia);
        const doMembro = await criar();
        await excluir(daBia.codigo, bia);
        await excluir(doMembro.codigo);
        const r = await servidor.chamar("delete", "/projetos/proj-time/lixeira", { usuario: bia });
        expect(r.status).toBe(200);
        expect(r.corpo).toEqual({ apagadas: 1, mantidas: 1 });
        expect((await lixeira()).corpo.map((i: any) => i.codigo)).toEqual([doMembro.codigo]);
        expect((await servidor.chamar("post", `/tarefas/${daBia.codigo}/restaurar`, { usuario: bia })).status).toBe(404);
        const fora = comPapel(new Usuario("Fê", "fe@konvex.com.br", true, "x", ctx.senioridade, "usr-fe"), "membro");
        await ctx.factory.criarUsuarioRepository().criar(fora);
        expect((await servidor.chamar("delete", "/projetos/proj-time/lixeira", { usuario: fora })).status).toBe(403);
    });

    it("passado o prazo de 7 dias, some da lixeira e não restaura mais (mesmo antes da limpeza)", async () => {
        const t = await criar();
        await excluir(t.codigo);
        await ctx.factory.criarTarefaRepository().restaurar(t.codigo);
        await ctx.factory.criarTarefaRepository().moverParaLixeira(t.codigo, ctx.membro.codigo, new Date(Date.now() - 8 * 86_400_000));
        expect((await lixeira()).corpo).toEqual([]);
        expect((await servidor.chamar("post", `/tarefas/${t.codigo}/restaurar`, { usuario: ctx.membro })).status).toBe(404);
    });
});
