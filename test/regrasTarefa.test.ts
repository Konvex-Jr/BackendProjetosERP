import Usuario from "../source/domain/entity/Usuario";
import Projeto from "../source/domain/entity/Projeto";
import Tarefa from "../source/domain/entity/Tarefa";
import Area from "../source/domain/entity/Area";
import TipoProjeto from "../source/domain/enum/TipoProjeto";
import { areasDaInovacao, nivelNoProjeto, regrasTarefa } from "../source/shared/seguranca/regrasTarefa";
import { criarContexto, dataFim, dataInicio } from "./fixtures";
import { autenticado, comPapel } from "./papel";

describe("regrasTarefa.editar (sessão 24b)", () => {
    const auth = (u: Usuario) => autenticado(u);

    async function montar(opcoes: Record<string, never> = {}) {
        const { senioridade, membro, gerente } = await criarContexto();
        const criador = comPapel(new Usuario("Bruno", "bruno@konvex.com.br", true, "x", senioridade, "usr-bruno"), "membro");
        const projeto = new Projeto("Time", "d", dataInicio, dataFim, undefined, [membro, criador], "proj-time", opcoes);
        const tarefa = (criadaPor: Usuario | null) =>
            new Tarefa(projeto, "T", dataInicio, dataFim, undefined, undefined, null, null, null, [membro], [], "t-1", null, criadaPor);
        return { membro, gerente, criador, projeto, tarefa };
    }

    it("participante que criou edita e, desde a 32a, também troca os responsáveis", async () => {
        const { criador, projeto, tarefa } = await montar();
        const r = regrasTarefa(auth(criador), tarefa(criador), projeto);
        expect(r.editar).toBe(true);
        expect(r.organizar).toBe(true);
    });

    it("participante que não criou não edita", async () => {
        const { membro, criador, projeto, tarefa } = await montar();
        expect(regrasTarefa(auth(membro), tarefa(criador), projeto).editar).toBe(false);
    });

    it("criador que saiu da equipe não edita", async () => {
        const { criador, projeto, tarefa } = await montar();
        const sem = new Projeto("Time", "d", dataInicio, dataFim, undefined, [], "proj-time");
        expect(regrasTarefa(auth(criador), tarefa(criador), sem).editar).toBe(false);
        expect(projeto.membros).toHaveLength(2);
    });

    it("tarefa sem criador: só gestão edita", async () => {
        const { membro, gerente, criador, projeto, tarefa } = await montar();
        expect(regrasTarefa(auth(criador), tarefa(null), projeto).editar).toBe(false);
        expect(regrasTarefa(auth(membro), tarefa(null), projeto).editar).toBe(false);
        expect(regrasTarefa(auth(gerente), tarefa(null), projeto).editar).toBe(true);
    });

    it("sigiloso sem acesso completo: não edita", async () => {
        const { criador, tarefa } = await montar();
        const sig = new Projeto("Sig", "d", dataInicio, dataFim, undefined, [], "proj-time", {});
        expect(regrasTarefa(auth(criador), tarefa(criador), sig).editar).toBe(false);
    });
});

describe("sessão 32a: hierarquia e aprovação", () => {
    const auth = (u: Usuario) => autenticado(u);
    // Geral da área: quem lidera a área (Lia, sem tarefas.aprovar) conta como líder pelo cargo.
    const geralDe = () => ({
        geralDaArea: true,
        tipo: TipoProjeto.INTERNO,
        area: new Area("Projetos"),
        lider: null,
        lideresDaArea: ["usr-lia"],
    });

    async function montar(detalhes: Record<string, unknown> = {}) {
        const { senioridade } = await criarContexto();
        const pessoa = (nome: string, papel: Parameters<typeof comPapel>[1]) =>
            comPapel(new Usuario(nome, `${nome.toLowerCase()}@konvex.com.br`, true, "x", senioridade, `usr-${nome.toLowerCase()}`), papel);
        const lia = pessoa("Lia", "membro");
        const ana = pessoa("Ana", "membro");
        const bia = pessoa("Bia", "membro");
        const gil = pessoa("Gil", "gerente");
        const dora = pessoa("Dora", "diretor");
        const pres = pessoa("Pres", "presidente");
        const projeto = new Projeto("Time", "d", dataInicio, dataFim, undefined, [lia, ana, bia], "proj-time", { lider: lia, ...detalhes });
        const tarefa = (criadaPor: Usuario | null, responsaveis: Usuario[] = [ana]) =>
            new Tarefa(projeto, "T", dataInicio, dataFim, undefined, undefined, null, null, null, responsaveis, [], "t-1", null, criadaPor);
        return { lia, ana, bia, gil, dora, pres, projeto, tarefa };
    }

    it("nível no projeto: cargo em Projetos; líder fica entre gerente e assessor", () => {
        expect(nivelNoProjeto(2, false)).toBe(2);
        expect(nivelNoProjeto(null, true)).toBe(3.5);
        expect(nivelNoProjeto(3, true)).toBe(3);
        expect(nivelNoProjeto(null, false)).toBe(4);
        expect(nivelNoProjeto(4, false)).toBe(4);
    });

    it("tarefa do membro: outro membro não edita; líder, gerente e diretor editam", async () => {
        const { lia, ana, bia, gil, dora, projeto, tarefa } = await montar();
        const t = tarefa(ana);
        const ctx = { posicaoCriador: 4 };
        expect(regrasTarefa(auth(bia), t, projeto, ctx).editar).toBe(false);
        expect(regrasTarefa(auth(lia), t, projeto, ctx).editar).toBe(true);
        expect(regrasTarefa(auth(gil), t, projeto, ctx).editar).toBe(true);
        expect(regrasTarefa(auth(dora), t, projeto, ctx).editar).toBe(true);
    });

    it("tarefa do diretor: gerente e líder não editam; presidente edita", async () => {
        const { lia, gil, dora, pres, projeto, tarefa } = await montar();
        const t = tarefa(dora);
        const ctx = { posicaoCriador: 2 };
        expect(regrasTarefa(auth(gil), t, projeto, ctx).editar).toBe(false);
        expect(regrasTarefa(auth(lia), t, projeto, ctx).editar).toBe(false);
        expect(regrasTarefa(auth(dora), t, projeto, ctx).editar).toBe(true);
        expect(regrasTarefa(auth(pres), t, projeto, ctx).editar).toBe(true);
    });

    it("tarefa do líder: outro membro não edita; gerente edita", async () => {
        const { lia, bia, gil, projeto, tarefa } = await montar();
        const t = tarefa(lia);
        expect(regrasTarefa(auth(bia), t, projeto, { posicaoCriador: 4 }).editar).toBe(false);
        expect(regrasTarefa(auth(gil), t, projeto, { posicaoCriador: 4 }).editar).toBe(true);
    });

    it("criador inativo que era gerente (posição pelo último cargo): líder não edita, diretor edita", async () => {
        const { lia, dora, projeto, tarefa } = await montar();
        const { senioridade } = await criarContexto();
        const ex = new Usuario("Ex", "ex@konvex.com.br", false, "x", senioridade, "usr-ex");
        const t = tarefa(ex);
        expect(regrasTarefa(auth(lia), t, projeto, { posicaoCriador: 3 }).editar).toBe(false);
        expect(regrasTarefa(auth(dora), t, projeto, { posicaoCriador: 3 }).editar).toBe(true);
    });

    it("aprovar: líder no projeto comum sim; líder responsável, membro não; gerente que abre sim", async () => {
        const { lia, ana, gil, projeto, tarefa } = await montar();
        expect(regrasTarefa(auth(lia), tarefa(ana, [ana]), projeto).aprovar).toBe(true);
        expect(regrasTarefa(auth(lia), tarefa(ana, [lia]), projeto).aprovar).toBe(false);
        expect(regrasTarefa(auth(ana), tarefa(ana, [ana]), projeto).aprovar).toBe(false);
        expect(regrasTarefa(auth(gil), tarefa(ana, [ana]), projeto).aprovar).toBe(true);
    });

    it("aprovar: no geral e na Inovação o líder não aprova", async () => {
        const { lia, ana, gil } = await montar();
        const geral = await montar(geralDe());
        expect(regrasTarefa(auth(geral.lia), geral.tarefa(ana, [ana]), geral.projeto).aprovar).toBe(false);
        const inov = await montar();
        expect(regrasTarefa(auth(inov.lia), inov.tarefa(ana, [ana]), inov.projeto, { daInovacao: true }).aprovar).toBe(false);
        expect(regrasTarefa(auth(gil), inov.tarefa(ana, [ana]), inov.projeto, { daInovacao: true }).aprovar).toBe(true);
        expect(lia).toBeDefined();
    });

    it("concluiDireto: tabela da spec", async () => {
        const { lia, ana, gil, projeto, tarefa } = await montar();
        // Gestão com tarefas.aprovar: direto, de outros e as suas.
        expect(regrasTarefa(auth(gil), tarefa(ana, [ana]), projeto).concluiDireto).toBe(true);
        expect(regrasTarefa(auth(gil), tarefa(gil, [gil]), projeto).concluiDireto).toBe(true);
        // Líder no projeto comum: direto a dos outros; a sua vai para análise.
        expect(regrasTarefa(auth(lia), tarefa(ana, [ana]), projeto).concluiDireto).toBe(true);
        expect(regrasTarefa(auth(lia), tarefa(lia, [lia]), projeto).concluiDireto).toBe(false);
        // Membro: sempre análise.
        expect(regrasTarefa(auth(ana), tarefa(ana, [ana]), projeto).concluiDireto).toBe(false);
        // Líder no geral: análise.
        const geral = await montar(geralDe());
        expect(regrasTarefa(auth(geral.lia), geral.tarefa(ana, [ana]), geral.projeto).concluiDireto).toBe(false);
    });

    it("reordenar: equipe atual sim; quem saiu não", async () => {
        const { ana, tarefa } = await montar();
        const { projeto } = await montar();
        expect(regrasTarefa(auth(ana), tarefa(ana), projeto).reordenar).toBe(true);
        const semAna = new Projeto("Time", "d", dataInicio, dataFim, undefined, [], "proj-time");
        expect(regrasTarefa(auth(ana), tarefa(ana), semAna).reordenar).toBe(false);
    });

    it("áreas da Inovação: a área chamada Inovação e as subáreas dela", () => {
        const projetos = new Area("Projetos");
        const inov = new Area("Inovação", projetos.codigo);
        const lab = new Area("Laboratório", inov.codigo);
        const mkt = new Area("Marketing");
        expect([...areasDaInovacao([projetos, inov, lab, mkt])].sort()).toEqual([inov.codigo, lab.codigo].sort());
    });
});
