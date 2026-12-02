import Usuario from "../../source/domain/entity/Usuario";
import Area from "../../source/domain/entity/Area";
import { novoGeral } from "../../source/domain/entity/ProjetoGeral";
import Projeto from "../../source/domain/entity/Projeto";
import { criarContexto, criarTarefa, dataFim, dataInicio } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Sessão 33b: /projetos/:codigo/requisitos (ler = acesso completo; escrever = líder e gestão). */
describe("Requisitos do projeto", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let lider: Usuario;
    let deFora: Usuario;
    let projeto: Projeto;
    let outro: Projeto;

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
        outro = await projetos.criar(new Projeto("Outro", "d", dataInicio, dataFim, undefined, [lider], "proj-out", { lider }));
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const criar = (usuario: Usuario, corpo: unknown, codigo = "proj-nor") =>
        servidor.chamar("post", `/projetos/${codigo}/requisitos`, { usuario, corpo });
    const ler = (usuario: Usuario, codigo = "proj-nor") => servidor.chamar("get", `/projetos/${codigo}/requisitos`, { usuario });

    it("lote colado: recorta, ignora vazios e numera em sequência; GET devolve na ordem", async () => {
        const r = await criar(lider, { tipo: "RF", textos: [" Login ", "", "  ", "Cadastro"] });
        expect(r.status).toBe(200);
        expect(r.corpo.map((x: any) => [x.rotulo, x.texto])).toEqual([
            ["RF01", "Login"],
            ["RF02", "Cadastro"],
        ]);
        await criar(ctx.gerente, { tipo: "RN", textos: ["Regra"] });
        const lido = await ler(ctx.membro);
        expect([lido.status, lido.corpo.map((x: any) => x.rotulo)]).toEqual([200, ["RF01", "RF02", "RN01"]]);
    });

    it("tipo inválido, nenhum texto, textos fora do formato e mais de 200: 400", async () => {
        const codigo = async (corpo: unknown) => {
            const r = await criar(lider, corpo);
            return [r.status, r.corpo.codigo];
        };
        expect(await codigo({ tipo: "XX", textos: ["a"] })).toEqual([400, "REQUISITO_TIPO_INVALIDO"]);
        expect(await codigo({ tipo: "RF", textos: [" ", ""] })).toEqual([400, "REQUISITOS_VAZIOS"]);
        expect(await codigo({ tipo: "RF", textos: "a;b" })).toEqual([400, "REQUISITOS_INVALIDOS"]);
        expect(await codigo({ tipo: "RF", textos: [1] })).toEqual([400, "REQUISITOS_INVALIDOS"]);
        expect(await codigo({ tipo: "RF", textos: Array(201).fill("a") })).toEqual([400, "REQUISITOS_DEMAIS"]);
        expect((await ler(lider)).corpo).toEqual([]);
    });

    it("edita só o texto; o tipo e o número ficam", async () => {
        const [r] = (await criar(lider, { tipo: "AC", textos: ["a"] })).corpo;
        const e = await servidor.chamar("put", `/projetos/proj-nor/requisitos/${r.codigo}`, {
            usuario: lider,
            corpo: { texto: " b ", tipo: "RF" },
        });
        expect([e.status, e.corpo.rotulo, e.corpo.texto]).toEqual([200, "AC01", "b"]);
        const vazio = await servidor.chamar("put", `/projetos/proj-nor/requisitos/${r.codigo}`, { usuario: lider, corpo: { texto: " " } });
        expect([vazio.status, vazio.corpo.codigo]).toEqual([400, "REQUISITO_TEXTO_INVALIDO"]);
    });

    it("excluir: livre some; ligado a tarefa (mesmo na lixeira) = 409 REQUISITO_EM_USO", async () => {
        const [a, b] = (await criar(lider, { tipo: "RF", textos: ["a", "b"] })).corpo;
        const excluir = (codigo: string) => servidor.chamar("delete", `/projetos/proj-nor/requisitos/${codigo}`, { usuario: lider });
        expect((await excluir(b.codigo)).status).toBe(200);
        const t = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-req");
        const tarefas = ctx.factory.criarTarefaRepository();
        await tarefas.editar(t.comCronograma({ ...t.cronograma, requisitos: [a.codigo] }));
        await tarefas.moverParaLixeira(t.codigo, ctx.membro.codigo, new Date());
        const r = await excluir(a.codigo);
        expect([r.status, r.corpo.codigo]).toEqual([409, "REQUISITO_EM_USO"]);
        expect(r.corpo.message).toContain("1 tarefa na lixeira do projeto");
        expect((await ler(lider)).corpo.map((x: any) => x.rotulo)).toEqual(["RF01"]);
    });

    it("requisito de outro projeto no PUT e no DELETE: 404", async () => {
        const [r] = (await criar(lider, { tipo: "RF", textos: ["a"] }, "proj-out")).corpo;
        const put = await servidor.chamar("put", `/projetos/proj-nor/requisitos/${r.codigo}`, { usuario: lider, corpo: { texto: "x" } });
        const del = await servidor.chamar("delete", `/projetos/proj-nor/requisitos/${r.codigo}`, { usuario: lider });
        expect([put.status, del.status]).toEqual([404, 404]);
        expect((await ler(lider, "proj-out")).corpo).toHaveLength(1);
        expect(outro.codigo).toBe("proj-out");
    });

    it("membro: escrita 403 e leitura 200; fora da equipe 403 PROJETO_SEM_ACESSO; sem login 401", async () => {
        const [r] = (await criar(lider, { tipo: "RF", textos: ["a"] })).corpo;
        const m = await criar(ctx.membro, { tipo: "RF", textos: ["x"] });
        expect([m.status, m.corpo.codigo]).toEqual([403, "REQUISITO_SEM_PERMISSAO"]);
        expect(
            (await servidor.chamar("put", `/projetos/proj-nor/requisitos/${r.codigo}`, { usuario: ctx.membro, corpo: { texto: "x" } }))
                .status,
        ).toBe(403);
        expect((await servidor.chamar("delete", `/projetos/proj-nor/requisitos/${r.codigo}`, { usuario: ctx.membro })).status).toBe(403);
        expect((await ler(ctx.membro)).status).toBe(200);
        const fora = await ler(deFora);
        expect([fora.status, fora.corpo.codigo]).toEqual([403, "PROJETO_SEM_ACESSO"]);
        expect((await servidor.chamar("get", "/projetos/proj-nor/requisitos")).status).toBe(401);
    });

    it("projeto geral: 400 PROJETO_GERAL_FIXO", async () => {
        const area = await ctx.factory.criarAreaRepository().criar(new Area("Jurídico", null, true, "area-jur"));
        const geral = await ctx.factory.criarProjetoRepository().criar(novoGeral(area, dataInicio));
        const r = await criar(ctx.gerente, { tipo: "RF", textos: ["a"] }, geral.codigo);
        expect([r.status, r.corpo.codigo]).toEqual([400, "PROJETO_GERAL_FIXO"]);
    });
});
