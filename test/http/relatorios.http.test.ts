import Cargo from "../../source/domain/entity/Cargo";
import Area from "../../source/domain/entity/Area";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import ClasseProjeto from "../../source/domain/entity/ClasseProjeto";
import Projeto from "../../source/domain/entity/Projeto";
import Tarefa from "../../source/domain/entity/Tarefa";
import Usuario from "../../source/domain/entity/Usuario";
import StatusTarefa from "../../source/domain/enum/StatusTarefa";
import { criarContexto } from "../fixtures";
import { comPapel } from "../papel";
import { subirServidor } from "./servidorTeste";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Sessão 35a: relatórios de contribuição, alocação e resumo, recortados pela alçada. */
describe("Relatórios (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let diretor: Usuario;
    let gerente: Usuario;
    let ana: Usuario;
    let rui: Usuario;

    const pessoa = async (nome: string, codigo: string, papel: "diretor" | "gerenteDaArea" | "membro") => {
        const p = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo), papel);
        await ctx.factory.criarUsuarioRepository().criar(p);
        return p;
    };
    const concluida = async (projeto: Projeto, responsavel: Usuario, conclusao: string, prazo = "2026-10-20") => {
        const t = new Tarefa(projeto, "T", d("2026-10-01"), d(prazo), StatusTarefa.CONCLUIDA, "", d(conclusao), [], [responsavel], []);
        await ctx.factory.criarTarefaRepository().criar(t);
    };
    const get = (caminho: string, usuario?: Usuario) => servidor.chamar("get", caminho, { usuario });

    beforeEach(async () => {
        ctx = await criarContexto();
        diretor = await pessoa("Dora Diretora", "usr-dora", "diretor");
        gerente = await pessoa("Gabi Gerente", "usr-gabi", "gerenteDaArea");
        ana = await pessoa("Ana Projetos", "usr-ana-p", "membro");
        rui = await pessoa("Rui Marketing", "usr-rui-m", "membro");
        const areas = ctx.factory.criarAreaRepository();
        const projetos = await areas.criar(new Area("Projetos", null, true, "area-projetos-teste", true, true));
        const marketing = await areas.criar(new Area("Marketing", null, true, "area-marketing-teste"));
        const periodos = ctx.factory.criarPeriodoAreaRepository();
        await periodos.criar(new PeriodoArea(ana.codigo, projetos, null, d("2026-01-01"), null, null));
        await periodos.criar(new PeriodoArea(rui.codigo, marketing, null, d("2026-01-01"), null, null));
        const repo = ctx.factory.criarProjetoRepository();
        const deProjetos = await repo.criar(
            new Projeto("Site", "d", d("2026-09-01"), d("2026-12-01"), undefined, [ana, rui], "proj-site").copiar({ area: projetos }),
        );
        const deMarketing = await repo.criar(
            new Projeto("Campanha", "d", d("2026-09-01"), d("2026-12-01"), undefined, [ana, rui], "proj-camp").copiar({ area: marketing }),
        );
        await concluida(deProjetos, ana, "2026-10-15");
        await concluida(deMarketing, ana, "2026-10-25");
        await concluida(deMarketing, rui, "2026-10-31");
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => {
        await servidor.fechar();
    });

    const OUTUBRO = "de=2026-10-01&ate=2026-10-31";

    it("sem login responde 401", async () => {
        expect((await get(`/relatorios/contribuicao?${OUTUBRO}`)).status).toBe(401);
    });

    it("membro sem permissão recebe 403", async () => {
        const r = await get(`/relatorios/resumo?${OUTUBRO}`, ana);
        expect(r.status).toBe(403);
        expect(r.corpo.codigo).toBe("RELATORIOS_SEM_PERMISSAO");
    });

    it("diretora vê as pessoas das duas áreas e todas as tarefas", async () => {
        const r = await get(`/relatorios/contribuicao?${OUTUBRO}`, diretor);
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({ de: "2026-10-01", ate: "2026-10-31" });
        const linha = (codigo: string) => r.corpo.pessoas.find((p: any) => p.codigo === codigo);
        expect(linha(ana.codigo)).toMatchObject({ concluidas: 2, noPrazo: 50, horasEstimadas: null, projetos: 2, naEj: true });
        expect(linha(rui.codigo)).toMatchObject({ concluidas: 1 });
    });

    it("gerente de Projetos não vê pessoa nem número de projeto de Marketing", async () => {
        const r = await get(`/relatorios/contribuicao?${OUTUBRO}`, gerente);
        expect(r.status).toBe(200);
        const codigos = r.corpo.pessoas.map((p: any) => p.codigo);
        expect(codigos).toContain(ana.codigo);
        expect(codigos).not.toContain(rui.codigo);
        expect(r.corpo.pessoas.find((p: any) => p.codigo === ana.codigo)).toMatchObject({ concluidas: 1, projetos: 1 });
    });

    it("alocação devolve 12 meses e o total", async () => {
        const r = await get("/relatorios/alocacao?ano=2026&medida=concluidas", diretor);
        expect(r.status).toBe(200);
        const ana2 = r.corpo.pessoas.find((p: any) => p.codigo === ana.codigo);
        expect(r.corpo).toMatchObject({ ano: 2026, medida: "concluidas" });
        expect(ana2.meses).toHaveLength(12);
        expect(ana2.meses[9]).toBe(2);
        expect(ana2.total).toBe(2);
    });

    it("resumo traz totais e a tabela por área da alçada", async () => {
        const r = await get(`/relatorios/resumo?${OUTUBRO}`, gerente);
        expect(r.status).toBe(200);
        expect(r.corpo.totais.concluidas).toBe(1);
        expect(r.corpo.linhas.map((a: any) => a.nome)).toEqual(["Projetos"]);
    });

    it("contribuição traz as concluídas com atraso", async () => {
        const r = await get(`/relatorios/contribuicao?${OUTUBRO}`, diretor);
        expect(r.corpo.pessoas.find((p: any) => p.codigo === ana.codigo)).toMatchObject({ concluidas: 2, comAtraso: 1 });
        expect(r.corpo.pessoas.find((p: any) => p.codigo === rui.codigo)).toMatchObject({ concluidas: 1, comAtraso: 1 });
    });

    it("resumo por projeto mostra só os projetos da alçada", async () => {
        const r = await get(`/relatorios/resumo?${OUTUBRO}&agrupar=projeto`, gerente);
        expect(r.status).toBe(200);
        expect(r.corpo.agrupar).toBe("projeto");
        expect(r.corpo.linhas.map((l: any) => l.nome)).toEqual(["Site"]);
        const todas = await get(`/relatorios/resumo?${OUTUBRO}&agrupar=projeto`, diretor);
        expect(todas.corpo.linhas.map((l: any) => l.nome)).toEqual(["Campanha", "Site"]);
    });

    it("filtro de classe recorta a contribuição e o resumo", async () => {
        await ctx.factory.criarClasseProjetoRepository().criar(new ClasseProjeto("cls-teste-35b", "Classe 35b"));
        const repo = ctx.factory.criarProjetoRepository();
        const site = (await repo.buscarPorCodigo("proj-site"))!;
        await repo.editar(site.copiar({ classe: new ClasseProjeto("cls-teste-35b", "Classe 35b") }));
        const c = await get(`/relatorios/contribuicao?${OUTUBRO}&classe=cls-teste-35b`, diretor);
        expect(c.status).toBe(200);
        expect(c.corpo.pessoas.find((p: any) => p.codigo === ana.codigo).concluidas).toBe(1);
        const r = await get(`/relatorios/resumo?${OUTUBRO}&agrupar=projeto&classe=cls-teste-35b`, diretor);
        expect(r.corpo.linhas.map((l: any) => l.nome)).toEqual(["Site"]);
        expect(r.corpo.totais.concluidas).toBe(1);
    });

    it("sem permissão a classe inválida continua 403", async () => {
        expect((await get(`/relatorios/resumo?${OUTUBRO}&classe=nada`, ana)).status).toBe(403);
    });

    it("quem é de outra área e participa de Projetos aparece na alçada de Projetos (sessão 37)", async () => {
        const areas = ctx.factory.criarAreaRepository();
        const pessoasArea = await areas.criar(new Area("Pessoas", null, true, "area-pessoas-teste"));
        const cargos = ctx.factory.criarCargoRepository();
        await cargos.criar(new Cargo("Assessor", true, undefined, false, 4));
        const gerentePessoas = await cargos.criar(new Cargo("Gerente", true, undefined, true, 3));
        const pri = await pessoa("Pri Pessoas", "usr-pri-p", "membro");
        await ctx.factory
            .criarPeriodoAreaRepository()
            .criar(new PeriodoArea(pri.codigo, pessoasArea, gerentePessoas, d("2026-01-01"), null, null));
        const site = (await ctx.factory.criarProjetoRepository().buscarPorCodigo("proj-site"))!;
        await concluida(site, pri, "2026-10-12");

        const r = await get(`/relatorios/contribuicao?${OUTUBRO}`, gerente);
        expect(r.corpo.pessoas.find((p: any) => p.codigo === pri.codigo)).toMatchObject({ concluidas: 1 });
        const marketing = await get(`/relatorios/contribuicao?${OUTUBRO}`, diretor);
        expect(marketing.corpo.pessoas.filter((p: any) => p.codigo === pri.codigo)).toHaveLength(1);
    });

    it("conclusão no último dia do intervalo conta", async () => {
        const r = await get("/relatorios/contribuicao?de=2026-10-01&ate=2026-10-15", gerente);
        expect(r.corpo.pessoas.find((p: any) => p.codigo === ana.codigo).concluidas).toBe(1);
    });

    it.each([
        ["de depois de ate", "/relatorios/contribuicao?de=2026-10-31&ate=2026-10-01", "PERIODO_INVALIDO"],
        ["sem ate", "/relatorios/resumo?de=2026-10-01", "PERIODO_INVALIDO"],
        ["data que não existe", "/relatorios/resumo?de=2026-02-30&ate=2026-03-10", "PERIODO_INVALIDO"],
        ["mais de 5 anos", "/relatorios/contribuicao?de=2020-01-01&ate=2025-06-01", "PERIODO_INVALIDO"],
        ["ano antes de 2020", "/relatorios/alocacao?ano=2019", "ANO_INVALIDO"],
        ["ano que não é número", "/relatorios/alocacao?ano=abc", "ANO_INVALIDO"],
        ["medida desconhecida", "/relatorios/alocacao?ano=2026&medida=x", "MEDIDA_INVALIDA"],
        ["agrupamento desconhecido", "/relatorios/resumo?de=2026-10-01&ate=2026-10-31&agrupar=time", "AGRUPAR_INVALIDO"],
        ["classe que não existe", "/relatorios/contribuicao?de=2026-10-01&ate=2026-10-31&classe=nada", "CLASSE_INVALIDA"],
        ["classe que não existe no resumo", "/relatorios/resumo?de=2026-10-01&ate=2026-10-31&classe=nada", "CLASSE_INVALIDA"],
    ])("%s responde 400", async (_nome, caminho, codigo) => {
        const r = await get(caminho, diretor);
        expect(r.status).toBe(400);
        expect(r.corpo.codigo).toBe(codigo);
    });
});
