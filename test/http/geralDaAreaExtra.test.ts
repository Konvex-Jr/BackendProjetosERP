import Area from "../../source/domain/entity/Area";
import Cargo from "../../source/domain/entity/Cargo";
import PeriodoArea from "../../source/domain/entity/PeriodoArea";
import Projeto from "../../source/domain/entity/Projeto";
import Usuario from "../../source/domain/entity/Usuario";
import { novoGeral } from "../../source/domain/entity/ProjetoGeral";
import { criarContexto } from "../fixtures";
import { subirServidor, tokenPara } from "./servidorTeste";
import { comPapel, Papel } from "../papel";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * Lacunas da sessão 23b, com as regras de hoje (31a, 32a e back #54):
 * - a equipe do geral vem dos períodos abertos na área; no geral da área obrigatória (Projetos), das subáreas também;
 * - o geral abre por inteiro só para a equipe, quem lidera a área (ou uma acima), `projetos.abrirTodos` e
 *   `projetos.abrirDaArea` da área do cargo (sem as subáreas); os demais veem o cartão;
 * - tarefa de projeto que a pessoa não vê completo: anexos e comentários respondem 404.
 */
describe("Geral da área: subáreas, quem está fora e troca de tipo do projeto", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let projetos: Area;
    let inovacao: Area;
    let comercial: Area;
    let vendas: Area;
    const gerais: Record<string, Projeto> = {};
    let ana: Usuario; // Inovação (subárea de Projetos)
    let beto: Usuario; // Projetos
    let caio: Usuario; // Vendas (subárea de Comercial)
    let dani: Usuario; // Comercial
    let lia: Usuario; // Comercial, cargo que lidera
    let gil: Usuario; // sem período; papel gerenteDaArea (cargo em "area-projetos-teste")
    let dora: Usuario; // diretora

    async function pessoa(nome: string, papel: Papel): Promise<Usuario> {
        const u = comPapel(
            new Usuario(nome, `${nome.toLowerCase()}@konvex.com.br`, true, "x", ctx.senioridade, `usr-${nome.toLowerCase()}`),
            papel,
        );
        await ctx.factory.criarUsuarioRepository().criar(u);
        return u;
    }

    async function periodo(u: Usuario, area: Area, cargo: Cargo | null = null): Promise<void> {
        await ctx.factory.criarPeriodoAreaRepository().criar(new PeriodoArea(u.codigo, area, cargo, dia("2026-01-10"), null, null));
    }

    /** "completo" ou "cartao", como a API devolve no GET do projeto. */
    async function acesso(u: Usuario, projeto: Projeto): Promise<string> {
        const r = await servidor.chamar("get", `/projetos/${projeto.codigo}`, { usuario: u });
        expect(r.status).toBe(200);
        return r.corpo.cartao === true ? "cartao" : "completo";
    }

    beforeEach(async () => {
        ctx = await criarContexto();
        const areas = ctx.factory.criarAreaRepository();
        // Mesmo código do cargo dos papéis "gerente"/"gerenteDaArea" (test/papel.ts); obrigatória como a da 032.
        projetos = await areas.criar(new Area("Projetos", null, true, "area-projetos-teste", true, true));
        inovacao = await areas.criar(new Area("Inovação", projetos.codigo));
        comercial = await areas.criar(new Area("Comercial"));
        vendas = await areas.criar(new Area("Vendas", comercial.codigo));
        for (const area of [projetos, inovacao, comercial, vendas]) {
            gerais[area.nome] = await ctx.factory.criarProjetoRepository().criar(novoGeral(area, dia("2026-11-01")));
        }
        const coordenador = await ctx.factory.criarCargoRepository().criar(new Cargo("Coordenador", true, undefined, true));

        ana = await pessoa("Ana3", "membro");
        beto = await pessoa("Beto", "membro");
        caio = await pessoa("Caio", "membro");
        dani = await pessoa("Dani", "membro");
        lia = await pessoa("Lia", "membro");
        gil = await pessoa("Gil", "gerenteDaArea");
        dora = await pessoa("Dora", "diretor");
        await periodo(ana, inovacao);
        await periodo(beto, projetos);
        await periodo(caio, vendas);
        await periodo(dani, comercial);
        await periodo(lia, comercial, coordenador);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    describe("pessoa em subárea", () => {
        it("equipe do geral de Projetos (área obrigatória) inclui quem está nas subáreas", async () => {
            const lido = (await ctx.factory.criarProjetoRepository().buscarGeralDaArea(projetos.codigo))!;
            expect(lido.membros.map((m) => m.codigo).sort()).toEqual([ana.codigo, beto.codigo].sort());
        });

        it("equipe do geral de área comum não inclui a subárea, e a da subárea não inclui a área pai", async () => {
            const repo = ctx.factory.criarProjetoRepository();
            const doComercial = (await repo.buscarGeralDaArea(comercial.codigo))!;
            const deVendas = (await repo.buscarGeralDaArea(vendas.codigo))!;
            const deInovacao = (await repo.buscarGeralDaArea(inovacao.codigo))!;
            expect(doComercial.membros.map((m) => m.codigo).sort()).toEqual([dani.codigo, lia.codigo].sort());
            expect(deVendas.membros.map((m) => m.codigo)).toEqual([caio.codigo]);
            expect(deInovacao.membros.map((m) => m.codigo)).toEqual([ana.codigo]);
            // Quem lidera a área de cima lidera a subárea, sem entrar na equipe dela.
            expect(deVendas.lideresDaArea).toEqual([lia.codigo]);
            expect(doComercial.lideresDaArea).toEqual([lia.codigo]);
        });

        it("quem está nas duas (Projetos e uma subárea) aparece uma vez, com o período da própria área", async () => {
            await periodo(ana, projetos);
            const lido = (await ctx.factory.criarProjetoRepository().buscarGeralDaArea(projetos.codigo))!;
            const daAna = lido.participacoes.filter((p) => p.usuario.codigo === ana.codigo);
            expect(daAna).toHaveLength(1);
            expect(lido.membros.map((m) => m.codigo).sort()).toEqual([ana.codigo, beto.codigo].sort());
        });

        it("acesso ao geral de Projetos: subárea e a própria área abrem; quem está noutra árvore vê o cartão", async () => {
            const geral = gerais["Projetos"];
            expect(await acesso(ana, geral)).toBe("completo");
            expect(await acesso(beto, geral)).toBe("completo");
            expect(await acesso(caio, geral)).toBe("cartao");
            expect(await acesso(gil, geral)).toBe("completo"); // projetos.abrirDaArea na área do cargo
            expect(await acesso(dora, geral)).toBe("completo");
        });

        it("acesso ao geral de uma subárea de Projetos: quem está só na área pai vê o cartão (abrirDaArea também)", async () => {
            const geral = gerais["Inovação"];
            expect(await acesso(ana, geral)).toBe("completo");
            expect(await acesso(beto, geral)).toBe("cartao");
            expect(await acesso(gil, geral)).toBe("cartao"); // abrirDaArea não desce às subáreas
            expect(await acesso(caio, geral)).toBe("cartao");
        });

        it("área comum: subárea não abre o geral da pai, pai não abre o da subárea; quem lidera a pai abre os dois", async () => {
            expect(await acesso(caio, gerais["Comercial"])).toBe("cartao");
            expect(await acesso(dani, gerais["Vendas"])).toBe("cartao");
            expect(await acesso(lia, gerais["Comercial"])).toBe("completo");
            expect(await acesso(lia, gerais["Vendas"])).toBe("completo");
            expect(await acesso(caio, gerais["Vendas"])).toBe("completo");
        });

        it("quem está na subárea cria tarefa no geral de Projetos; quem está fora recebe 403 PROJETO_SEM_ACESSO", async () => {
            const corpo = {
                codigoProjeto: gerais["Projetos"].codigo,
                titulo: "Organizar a sala",
                dataInicio: "2026-11-20T12:00:00.000Z",
                dataFim: "2026-11-27T12:00:00.000Z",
            };
            expect((await servidor.chamar("post", "/tarefas", { usuario: ana, corpo })).status).toBe(200);
            const fora = await servidor.chamar("post", "/tarefas", { usuario: caio, corpo });
            expect(fora.status).toBe(403);
            expect(fora.corpo.codigo).toBe("PROJETO_SEM_ACESSO");
        });
    });

    describe("anexos e comentários de tarefa do geral para quem está fora da área", () => {
        const PDF = Buffer.from("%PDF-1.4 teste");
        let tarefa: string;
        let anexo: string;

        const enviar = async (u: Usuario) => {
            const r = await fetch(`${servidor.base}/tarefas/${tarefa}/anexos`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/octet-stream",
                    "X-Nome-Arquivo": encodeURIComponent("ata.pdf"),
                    "access-token": tokenPara(u),
                },
                body: new Uint8Array(PDF),
            });
            const texto = await r.text();
            return { status: r.status, corpo: texto ? JSON.parse(texto) : null };
        };
        const baixar = async (u: Usuario) =>
            (await fetch(`${servidor.base}/anexos/${anexo}`, { headers: { "access-token": tokenPara(u) } })).status;

        beforeEach(async () => {
            const criada = await servidor.chamar("post", "/tarefas", {
                usuario: ana,
                corpo: {
                    codigoProjeto: gerais["Inovação"].codigo,
                    titulo: "Pesquisar IA",
                    dataInicio: "2026-11-20T12:00:00.000Z",
                    dataFim: "2026-11-27T12:00:00.000Z",
                },
            });
            expect(criada.status).toBe(200);
            tarefa = criada.corpo.codigo;
            const enviado = await enviar(ana);
            expect(enviado.status).toBe(200);
            anexo = enviado.corpo.codigo;
            const comentou = await servidor.chamar("post", `/tarefas/${tarefa}/comentarios`, {
                usuario: ana,
                corpo: { texto: "Começando" },
            });
            expect(comentou.status).toBeLessThan(300);
        });

        it("quem está na área lista, baixa e comenta", async () => {
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/anexos`, { usuario: ana })).corpo).toHaveLength(1);
            expect(await baixar(ana)).toBe(200);
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/comentarios`, { usuario: ana })).status).toBe(200);
        });

        it.each([
            ["outra árvore de áreas", () => caio],
            ["só a área pai (Projetos)", () => beto],
            ["abrirDaArea na área pai", () => gil],
        ])("%s: 404 em anexos (listar, enviar, baixar, excluir) e comentários (ler, escrever)", async (_rotulo, quem) => {
            const u = quem();
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/anexos`, { usuario: u })).status).toBe(404);
            expect((await enviar(u)).status).toBe(404);
            expect(await baixar(u)).toBe(404);
            expect((await servidor.chamar("delete", `/anexos/${anexo}`, { usuario: u })).status).toBe(404);
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/comentarios`, { usuario: u })).status).toBe(404);
            const escreveu = await servidor.chamar("post", `/tarefas/${tarefa}/comentarios`, { usuario: u, corpo: { texto: "oi" } });
            expect(escreveu.status).toBe(404);
        });

        it("quem lidera a área de cima (outra árvore) também recebe 404: liderança de Comercial não vale em Inovação", async () => {
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/anexos`, { usuario: lia })).status).toBe(404);
        });

        it("diretora (abrirTodos) lista e baixa", async () => {
            expect((await servidor.chamar("get", `/tarefas/${tarefa}/anexos`, { usuario: dora })).corpo).toHaveLength(1);
            expect(await baixar(dora)).toBe(200);
        });
    });

    describe("projeto interno vira de cliente pelo PUT /projetos/:codigo", () => {
        let interno: any;
        const base = {
            nome: "Processos internos",
            descricao: "Organizar",
            dataInicio: "2026-11-20T12:00:00.000Z",
            dataFim: "2026-12-20T12:00:00.000Z",
        };
        const editar = (u: Usuario, extra: object) =>
            servidor.chamar("put", `/projetos/${interno.codigo}`, { usuario: u, corpo: { ...base, ...extra } });

        beforeEach(async () => {
            const r = await servidor.chamar("post", "/projetos", {
                usuario: dora,
                corpo: { ...base, codigoClasse: "outro", tipo: "interno", codigoArea: projetos.codigo, codigosMembros: [ana.codigo] },
            });
            expect(r.status).toBe(200);
            interno = r.corpo;
        });

        it("só o tipo: vira cliente e mantém a área", async () => {
            const r = await editar(dora, { tipo: "cliente" });
            expect(r.status).toBe(200);
            expect(r.corpo.tipo).toBe("cliente");
            expect(r.corpo.area.codigo).toBe(projetos.codigo);
            const lista = await servidor.chamar("get", "/projetos?tipo=cliente", { usuario: dora });
            expect(lista.corpo.map((p: any) => p.codigo)).toContain(interno.codigo);
        });

        it("tipo cliente tirando a área: 400 AREA_OBRIGATORIA_CLIENTE e nada muda", async () => {
            const r = await editar(dora, { tipo: "cliente", codigoArea: null });
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("AREA_OBRIGATORIA_CLIENTE");
            const lido = await servidor.chamar("get", `/projetos/${interno.codigo}`, { usuario: dora });
            expect(lido.corpo.tipo).toBe("interno");
        });

        it("sem o campo tipo, o projeto continua interno", async () => {
            const r = await editar(dora, { nome: "Outro nome" });
            expect(r.status).toBe(200);
            expect(r.corpo.tipo).toBe("interno");
        });

        it("o cartão de quem está fora mostra a área só enquanto é interno", async () => {
            const antes = await servidor.chamar("get", `/projetos/${interno.codigo}`, { usuario: caio });
            expect(antes.corpo.cartao).toBe(true);
            expect(antes.corpo.area?.codigo).toBe(projetos.codigo);
            expect((await editar(dora, { tipo: "cliente" })).status).toBe(200);
            const depois = await servidor.chamar("get", `/projetos/${interno.codigo}`, { usuario: caio });
            expect(depois.corpo.cartao).toBe(true);
            expect(depois.corpo.tipo).toBe("cliente");
            expect(depois.corpo.area ?? null).toBeNull();
        });

        it("gerente da área (abrirDaArea) segue abrindo depois da troca: a área não mudou", async () => {
            expect((await editar(gil, { tipo: "cliente" })).status).toBe(200);
            expect(await acesso(gil, { codigo: interno.codigo } as Projeto)).toBe("completo");
        });

        it("e de volta: cliente sem área vira interno = 400 AREA_OBRIGATORIA_INTERNO", async () => {
            expect((await editar(dora, { tipo: "cliente" })).status).toBe(200);
            const r = await editar(dora, { tipo: "interno", codigoArea: null });
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("AREA_OBRIGATORIA_INTERNO");
        });

        it("o geral não troca de tipo: 400 PROJETO_GERAL_FIXO", async () => {
            const r = await servidor.chamar("put", `/projetos/${gerais["Projetos"].codigo}`, {
                usuario: dora,
                corpo: { ...base, tipo: "cliente" },
            });
            expect(r.status).toBe(400);
            expect(r.corpo.codigo).toBe("PROJETO_GERAL_FIXO");
        });
    });
});
