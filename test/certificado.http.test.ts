import { hash } from "bcrypt";
import { criarContexto, obrigatoriosDoProjeto } from "./fixtures";
import GerirCertificados from "../source/useCases/certificados/GerirCertificados";
import CriarProjeto from "../source/useCases/projetos/CriarProjeto";
import { subirServidor } from "./http/servidorTeste";
import { comPapel, darCargo } from "./papel";
import Usuario from "../source/domain/entity/Usuario";
import Projeto from "../source/domain/entity/Projeto";
import Participacao from "../source/domain/entity/Participacao";
import Tarefa from "../source/domain/entity/Tarefa";
import Area from "../source/domain/entity/Area";
import StatusProjeto from "../source/domain/enum/StatusProjeto";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import TipoProjeto from "../source/domain/enum/TipoProjeto";
import EnvioEmailMemoria from "../source/infra/email/EnvioEmailMemoria";

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const SENHA = "Senha@forte1";

describe("Certificado com assinatura eletrônica (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let presidente: Usuario;
    let exMembro: Usuario;
    let fora: Usuario;
    let emails: EnvioEmailMemoria;

    const chamar = (...a: Parameters<typeof servidor.chamar>) => servidor.chamar(...a);
    const projetoNovo = (codigo: string, participacoes: Participacao[], extra = {}) =>
        ctx.factory
            .criarProjetoRepository()
            .criar(
                new Projeto(
                    `Projeto ${codigo}`,
                    "d",
                    dia("2026-03-01"),
                    dia("2026-04-30"),
                    StatusProjeto.EM_EXECUCAO,
                    participacoes,
                    codigo,
                    extra,
                ),
            );
    const tarefa = (p: Projeto, codigo: string, quem: Usuario[], horas: number | null, status = StatusTarefa.CONCLUIDA) =>
        ctx.factory.criarTarefaRepository().criar(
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
                {
                    horasEstimadas: horas,
                },
            ),
        );
    const concluir = (codigo: string, status = "concluido") =>
        chamar("patch", `/projetos/${codigo}/status`, { usuario: presidente, corpo: { status } });
    const lotes = () => chamar("get", "/certificados/lotes", { usuario: presidente });
    const configurar = () =>
        ctx.factory.criarConfigCertificadoRepository().salvar({ orientadorNome: "Prof. Rui Lima", orientadorEmail: "rui@universidade.br" });
    const ultimoPara = (para: string) => [...emails.enviados].reverse().find((e) => e.para === para);
    const tokenDoLink = (texto: string) => /#\/assinar\/([A-Za-z0-9_-]+)/.exec(texto)![1];
    const codigoDoEmail = (texto: string) => /é (\d{6})/.exec(texto)![1];

    async function assinarPresidente() {
        const lote = (await lotes()).corpo[0];
        const r = await chamar("post", `/certificados/lotes/${lote.codigo}/assinar`, { usuario: presidente, corpo: { senha: SENHA } });
        expect(r.status).toBe(200);
        return { lote: lote.codigo, token: tokenDoLink(ultimoPara("rui@universidade.br")!.texto) };
    }

    beforeEach(async () => {
        ctx = await criarContexto();
        emails = ctx.factory.envioEmail;
        presidente = comPapel(
            new Usuario("Paula Presidente", "paula@konvex.com.br", true, await hash(SENHA, 4), ctx.senioridade, "usr-paula"),
            "presidente",
        );
        exMembro = comPapel(new Usuario("Edu Ex", "edu@konvex.com.br", true, "x", ctx.senioridade, "usr-edu"), "membro");
        fora = comPapel(new Usuario("Fábio Fora", "fabio@konvex.com.br", true, "x", ctx.senioridade, "usr-fabio"), "membro");
        for (const u of [presidente, exMembro, fora]) await ctx.factory.criarUsuarioRepository().criar(u);
        await darCargo(ctx.factory, presidente, "presidente");
        const p = await projetoNovo("p-ok", [
            new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") }),
            new Participacao(exMembro, { dataEntrada: dia("2026-03-01"), dataSaida: dia("2026-03-31") }),
        ]);
        await tarefa(p, "t1", [ctx.membro], 1.5);
        await tarefa(p, "t2", [ctx.membro, exMembro], 2);
        await tarefa(p, "t3", [ctx.membro], 5, StatusTarefa.PENDENTE);
        servidor = await subirServidor(ctx.factory);
    });
    afterEach(async () => servidor.fechar());

    it("concluir cria o lote, avisa e manda e-mail ao presidente; reabrir cancela; concluir de novo cria outro", async () => {
        expect((await concluir("p-ok")).status).toBe(200);
        expect((await lotes()).corpo).toEqual([expect.objectContaining({ projeto: "Projeto p-ok", situacao: "aguardando_presidente" })]);
        expect(ultimoPara("paula@konvex.com.br")?.assunto).toContain("Certificados para assinar");
        const avisos = (await chamar("get", "/avisos", { usuario: presidente })).corpo;
        expect(avisos.novidades.some((n: any) => n.tipo === "certificados_para_assinar" && n.lote.projeto === "Projeto p-ok")).toBe(true);

        await concluir("p-ok", "em_execucao");
        expect((await lotes()).corpo).toEqual([]);
        await concluir("p-ok");
        await concluir("p-ok"); // mesmo status: não duplica
        expect((await lotes()).corpo).toHaveLength(1);
    });

    it("projeto geral não gera lote", async () => {
        const area = await ctx.factory.criarAreaRepository().criar(new Area("Marketing"));
        await projetoNovo("p-geral", [new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") })], {
            area,
            tipo: TipoProjeto.INTERNO,
            geralDaArea: true,
        });
        await new (await import("../source/useCases/certificados/GerirCertificados")).default(ctx.factory).aoMudarStatus(
            StatusProjeto.EM_EXECUCAO,
            (await ctx.factory.criarProjetoRepository().buscarPorCodigo("p-geral"))!.copiar({ status: StatusProjeto.CONCLUIDO }),
        );
        expect((await lotes()).corpo).toEqual([]);
    });

    it("presidente: só ele vê e assina; senha errada; sem orientador; lista ao vivo com horas", async () => {
        await concluir("p-ok");
        expect((await chamar("get", "/certificados/lotes", { usuario: ctx.gerente })).status).toBe(403);
        const codigo = (await lotes()).corpo[0].codigo;
        const lote = await chamar("get", `/certificados/lotes/${codigo}`, { usuario: presidente });
        expect(lote.corpo.itens.map((i: any) => [i.pessoa, i.horas])).toEqual([
            ["Ana Silva", 3.5],
            ["Edu Ex", 2],
        ]);
        const assinar = (senha: string, usuario = presidente) =>
            chamar("post", `/certificados/lotes/${codigo}/assinar`, { usuario, corpo: { senha } });
        expect((await assinar(SENHA, ctx.gerente)).status).toBe(403);
        expect((await assinar(SENHA)).corpo.codigo ?? (await assinar(SENHA)).corpo.code).toBe("CERTIFICADO_SEM_ORIENTADOR");
        await configurar();
        const errada = await assinar("errada");
        expect([errada.status, errada.corpo.codigo]).toEqual([400, "SENHA_INCORRETA"]);
        const ok = await assinar(SENHA);
        expect(ok.status).toBe(200);
        expect(ok.corpo.situacao).toBe("aguardando_orientador");
        expect(ok.corpo.assinaturas.presidente.nome).toBe("Paula Presidente");
        expect(ok.corpo.itens.every((i: any) => i.codigoCertificado)).toBe(true);
        expect(ultimoPara("rui@universidade.br")?.texto).toMatch(/#\/assinar\//);
        const deNovo = await assinar(SENHA);
        expect([deNovo.status, deNovo.corpo.codigo]).toEqual([409, "LOTE_NAO_AGUARDA"]);
    });

    it("pessoa vê a situação; PDF só depois das duas assinaturas", async () => {
        await concluir("p-ok");
        await configurar();
        const minhas = async () => (await chamar("get", "/certificados", { usuario: ctx.membro })).corpo;
        expect(await minhas()).toEqual([
            expect.objectContaining({ situacao: "aguardando_presidente", horas: 3.5, codigoCertificado: null }),
        ]);
        const { token } = await assinarPresidente();
        expect((await minhas())[0]).toMatchObject({ situacao: "aguardando_orientador", codigoCertificado: null });

        await chamar("post", `/assinatura/${token}/codigo`, {});
        const codigo = codigoDoEmail(ultimoPara("rui@universidade.br")!.texto);
        expect((await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo } })).status).toBe(200);
        const disponivel = (await minhas())[0];
        expect(disponivel.situacao).toBe("disponivel");
        const cert = await chamar("get", `/certificados/${disponivel.codigoCertificado}`, { usuario: ctx.membro });
        expect(cert.corpo).toMatchObject({
            pessoa: "Ana Silva",
            horas: 3.5,
            assinaturas: { presidente: { nome: "Paula Presidente" }, orientador: { nome: "Prof. Rui Lima" } },
        });
        expect(cert.corpo.validacao).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
        expect(ultimoPara("ana@konvex.com.br")?.assunto).toContain("Seu certificado está disponível");
        // Outra pessoa não baixa; o presidente baixa (pessoa sem login).
        expect((await chamar("get", `/certificados/${disponivel.codigoCertificado}`, { usuario: fora })).status).toBe(404);
        expect((await chamar("get", `/certificados/${disponivel.codigoCertificado}`, { usuario: presidente })).status).toBe(200);
        // Validação pública.
        const v = await chamar("get", `/validacao/${cert.corpo.validacao.toLowerCase()}`, {});
        expect(v.corpo).toMatchObject({ pessoa: "Ana Silva", hash: cert.corpo.hash });
        expect((await chamar("get", "/validacao/AAAA-BBBB-CCCC", {})).status).toBe(404);
        // Link já usado.
        expect((await chamar("get", `/assinatura/${token}`, {})).status).toBe(404);
    });

    it("professor: link mostra os certificados; código espera 1 min; 5 erros invalidam; validação antes da assinatura é 404", async () => {
        await concluir("p-ok");
        await configurar();
        const { token } = await assinarPresidente();
        const link = await chamar("get", `/assinatura/${token}`, {});
        expect(link.corpo).toMatchObject({ projeto: "Projeto p-ok", orientador: "Prof. Rui Lima", emailMascarado: "ru**@universidade.br" });
        expect(link.corpo.certificados).toHaveLength(2);
        expect((await chamar("get", "/assinatura/token-que-nao-existe-1234567890", {})).status).toBe(404);

        expect((await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo: "123456" } })).corpo.codigo).toBe(
            "CODIGO_EXPIRADO",
        );
        expect((await chamar("post", `/assinatura/${token}/codigo`, {})).status).toBe(200);
        const recente = await chamar("post", `/assinatura/${token}/codigo`, {});
        expect([recente.status, recente.corpo.codigo]).toEqual([400, "CODIGO_RECENTE"]);
        const certo = codigoDoEmail(ultimoPara("rui@universidade.br")!.texto);
        const errado = certo === "000000" ? "111111" : "000000";
        for (let i = 0; i < 4; i++)
            expect((await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo: errado } })).corpo.codigo).toBe(
                "CODIGO_INVALIDO",
            );
        expect((await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo: errado } })).corpo.codigo).toBe("CODIGO_EXPIRADO");
        expect((await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo: certo } })).corpo.codigo).toBe("CODIGO_EXPIRADO");

        const minhas = (await chamar("get", "/certificados", { usuario: ctx.membro })).corpo;
        expect(minhas[0].codigoCertificado).toBeNull();
    });

    it("reenviar troca o link; o antigo deixa de valer; falha do e-mail aparece ao presidente", async () => {
        await concluir("p-ok");
        await configurar();
        const { lote, token } = await assinarPresidente();
        expect((await chamar("post", `/certificados/lotes/${lote}/reenviar`, { usuario: presidente })).status).toBe(200);
        const novo = tokenDoLink(ultimoPara("rui@universidade.br")!.texto);
        expect(novo).not.toBe(token);
        expect((await chamar("get", `/assinatura/${token}`, {})).status).toBe(404);
        expect((await chamar("get", `/assinatura/${novo}`, {})).status).toBe(200);
        emails.falhar = true;
        const falhou = await chamar("post", `/certificados/lotes/${lote}/reenviar`, { usuario: presidente });
        expect([falhou.status, falhou.corpo.codigo]).toEqual([503, "EMAIL_FALHOU"]);
    });

    it("presidente descarta lote que ainda o espera", async () => {
        await concluir("p-ok");
        const codigo = (await lotes()).corpo[0].codigo;
        expect((await chamar("post", `/certificados/lotes/${codigo}/cancelar`, { usuario: presidente })).status).toBe(200);
        expect((await lotes()).corpo).toEqual([]);
        expect((await chamar("get", "/certificados", { usuario: ctx.membro })).corpo).toEqual([]);
    });

    // Revisão final (04/12)
    it("arquivar o projeto concluído não descarta o lote; só voltar a ativo descarta", async () => {
        await concluir("p-ok");
        await concluir("p-ok", "arquivado");
        expect((await lotes()).corpo).toEqual([expect.objectContaining({ situacao: "aguardando_presidente" })]);
    });

    it("reenviar usa o professor da configuração atual (e-mail corrigido depois da assinatura)", async () => {
        await concluir("p-ok");
        await configurar();
        const { lote } = await assinarPresidente();
        await ctx.factory
            .criarConfigCertificadoRepository()
            .salvar({ orientadorNome: "Profa. Lia", orientadorEmail: "lia@universidade.br" });
        const r = await chamar("post", `/certificados/lotes/${lote}/reenviar`, { usuario: presidente });
        expect(r.corpo.orientador).toEqual({ nome: "Profa. Lia", email: "lia@universidade.br" });
        expect(ultimoPara("lia@universidade.br")?.texto).toMatch(/#\/assinar\//);
    });

    it("o presidente acha pela lista os lotes já assinados (para baixar o PDF de quem saiu)", async () => {
        await concluir("p-ok");
        await configurar();
        const { token } = await assinarPresidente();
        await chamar("post", `/assinatura/${token}/codigo`, {});
        const codigo = codigoDoEmail(ultimoPara("rui@universidade.br")!.texto);
        await chamar("post", `/assinatura/${token}/assinar`, { corpo: { codigo } });
        expect((await lotes()).corpo).toEqual([expect.objectContaining({ situacao: "assinado" })]);
    });

    it("lote sem ninguém (projeto excluído) não se assina", async () => {
        await concluir("p-ok");
        await configurar();
        const codigo = (await lotes()).corpo[0].codigo;
        const repo = ctx.factory.criarLoteCertificadoRepository();
        await repo.salvar({ ...(await repo.buscar(codigo))!, codigoProjeto: null });
        const r = await chamar("post", `/certificados/lotes/${codigo}/assinar`, { usuario: presidente, corpo: { senha: SENHA } });
        expect([r.status, r.corpo.codigo]).toEqual([400, "LOTE_VAZIO"]);
    });

    it("descartar pela troca de status não apaga a assinatura feita no meio (lote lido antes)", async () => {
        await concluir("p-ok");
        await configurar();
        const repo = ctx.factory.criarLoteCertificadoRepository();
        const lido = (await repo.buscarAtivoDoProjeto("p-ok"))!;
        await assinarPresidente();
        expect(await repo.cancelarSeAguardaPresidente(lido.codigo)).toBe(false);
        expect((await repo.buscar(lido.codigo))!.situacao).toBe("aguardando_orientador");
    });

    it("criar lote duplicado devolve null em vez de erro", async () => {
        await concluir("p-ok");
        expect(await ctx.factory.criarLoteCertificadoRepository().criar("p-ok", "Projeto p-ok")).toBeNull();
    });

    // Pendentes da revisão (04/12, "corrija")
    it("no máximo 10 códigos por link; reenviar libera de novo", async () => {
        await concluir("p-ok");
        await configurar();
        const { lote, token } = await assinarPresidente();
        let t = Date.now();
        const g = new GerirCertificados(ctx.factory, () => new Date(t));
        for (let i = 0; i < 10; i++) {
            await g.pedirCodigo(token);
            t += 61_000;
        }
        await expect(g.pedirCodigo(token)).rejects.toMatchObject({ codigo: "CODIGO_LIMITE" });
        await g.reenviar(lote, presidente);
        const novo = tokenDoLink(ultimoPara("rui@universidade.br")!.texto);
        await expect(g.pedirCodigo(novo)).resolves.toBeDefined();
    });

    it("rotas públicas de assinatura: 20 pedidos por IP em 15 minutos, depois 429", async () => {
        for (let i = 0; i < 20; i++)
            expect((await chamar("post", "/assinatura/token-que-nao-existe-1234567890/codigo", {})).status).toBe(404);
        const r = await chamar("post", "/assinatura/token-que-nao-existe-1234567890/assinar", { corpo: { codigo: "123456" } });
        expect([r.status, r.corpo.codigo]).toEqual([429, "MUITAS_TENTATIVAS"]);
    });

    it("excluir o projeto descarta o lote que espera o presidente; o certificado assinado segue no perfil", async () => {
        await concluir("p-ok");
        expect((await chamar("delete", "/projetos/p-ok", { usuario: presidente })).status).toBeLessThan(300);
        expect((await lotes()).corpo).toEqual([]);

        const p2 = await projetoNovo("p-2", [new Participacao(ctx.membro, { dataEntrada: dia("2026-03-01") })]);
        await tarefa(p2, "t9", [ctx.membro], 4);
        await concluir("p-2");
        await configurar();
        const { token } = await assinarPresidente();
        await chamar("post", `/assinatura/${token}/codigo`, {});
        await chamar("post", `/assinatura/${token}/assinar`, {
            corpo: { codigo: codigoDoEmail(ultimoPara("rui@universidade.br")!.texto) },
        });
        await chamar("delete", "/projetos/p-2", { usuario: presidente });
        const minhas = (await chamar("get", "/certificados", { usuario: ctx.membro })).corpo;
        expect(minhas).toEqual([expect.objectContaining({ projeto: "Projeto p-2", situacao: "disponivel" })]);
        expect((await chamar("get", `/certificados/${minhas[0].codigoCertificado}`, { usuario: ctx.membro })).status).toBe(200);
    });

    it("projeto criado já como Concluído gera o lote", async () => {
        const criado = await new CriarProjeto(ctx.factory).execute({
            nome: "Já pronto",
            descricao: "d",
            dataInicio: dia("2026-03-01"),
            dataFim: dia("2026-04-30"),
            status: StatusProjeto.CONCLUIDO,
            codigosMembros: [ctx.membro.codigo],
            ...(await obrigatoriosDoProjeto(ctx.factory)),
        } as any);
        expect((await ctx.factory.criarLoteCertificadoRepository().buscarAtivoDoProjeto(criado.codigo))?.situacao).toBe(
            "aguardando_presidente",
        );
    });
});
