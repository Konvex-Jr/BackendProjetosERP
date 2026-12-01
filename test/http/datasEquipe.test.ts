import { criarContexto, criarProjeto } from "../fixtures";
import { subirServidor } from "./servidorTeste";

/** Sessão 33a: corrigir a entrada (e a saída, de quem já saiu) de uma pessoa na equipe do projeto. */
describe("PATCH /projetos/:codigo/membros/:codigoParticipacao/datas", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let participacao: string;

    const datas = (corpo: object, usuario = ctx.gerente, codigo = participacao) =>
        servidor.chamar("patch", `/projetos/projeto-teste/membros/${codigo}/datas`, { usuario, corpo });
    const passagens = async () =>
        (await ctx.factory.criarProjetoRepository().buscarPorCodigo("projeto-teste"))!.participacoes.filter(
            (p) => p.usuario.codigo === ctx.membro.codigo,
        );

    beforeEach(async () => {
        ctx = await criarContexto();
        await criarProjeto(ctx.factory, ctx.membro);
        participacao = (await passagens())[0].codigo;
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    it("gestão corrige a entrada de quem está na equipe (data com horário vinda da tela)", async () => {
        const r = await datas({ dataEntrada: "2026-10-01T15:00:00.000Z" });
        expect(r.status).toBe(200);
        const [p] = await passagens();
        expect(p.dataEntrada.toISOString()).toBe("2026-10-01T00:00:00.000Z");
        expect(p.ativa).toBe(true);
    });

    it("sem permissão de editar projetos: 403", async () => {
        expect((await datas({ dataEntrada: "2026-10-01" }, ctx.membro)).status).toBe(403);
    });

    it("entrada no futuro: 400 ENTRADA_NO_FUTURO", async () => {
        const r = await datas({ dataEntrada: "2099-01-01" });
        expect(r.status).toBe(400);
        expect(r.corpo.code ?? r.corpo.codigo).toBe("ENTRADA_NO_FUTURO");
    });

    it("entrada vazia ou inválida: 400", async () => {
        expect((await datas({})).status).toBe(400);
        expect((await datas({ dataEntrada: "ontem" })).status).toBe(400);
    });

    it("quem está na equipe não sai por aqui: dataSaida = 400 PARTICIPACAO_ATIVA", async () => {
        const r = await datas({ dataEntrada: "2026-10-01", dataSaida: "2026-10-10" });
        expect(r.status).toBe(400);
        expect(r.corpo.code ?? r.corpo.codigo).toBe("PARTICIPACAO_ATIVA");
    });

    it("quem já saiu: corrige entrada e saída; saída antes da entrada = 400", async () => {
        await servidor.chamar("post", `/projetos/projeto-teste/membros/${participacao}/encerrar`, {
            usuario: ctx.gerente,
            corpo: { dataSaida: "2026-10-20" },
        });
        const ok = await datas({ dataEntrada: "2026-10-02", dataSaida: "2026-10-15" });
        expect(ok.status).toBe(200);
        const [p] = await passagens();
        expect(p.dataEntrada.toISOString()).toBe("2026-10-02T00:00:00.000Z");
        expect(p.dataSaida!.toISOString()).toBe("2026-10-15T00:00:00.000Z");

        const r = await datas({ dataEntrada: "2026-10-10", dataSaida: "2026-10-05" });
        expect(r.status).toBe(400);
        expect(r.corpo.code ?? r.corpo.codigo).toBe("PERIODO_PARTICIPACAO_INVALIDO");
    });

    it("quem já saiu sem mandar dataSaida: a saída fica como estava", async () => {
        await servidor.chamar("post", `/projetos/projeto-teste/membros/${participacao}/encerrar`, {
            usuario: ctx.gerente,
            corpo: { dataSaida: "2026-10-20" },
        });
        expect((await datas({ dataEntrada: "2026-10-03" })).status).toBe(200);
        expect((await passagens())[0].dataSaida!.toISOString()).toBe("2026-10-20T00:00:00.000Z");
    });

    it("passagens da mesma pessoa não podem se sobrepor: 400 PARTICIPACOES_SOBREPOSTAS", async () => {
        await servidor.chamar("post", `/projetos/projeto-teste/membros/${participacao}/encerrar`, {
            usuario: ctx.gerente,
            corpo: { dataSaida: "2026-10-20" },
        });
        await servidor.chamar("post", "/projetos/projeto-teste/membros", {
            usuario: ctx.gerente,
            corpo: { codigoUsuario: ctx.membro.codigo, dataEntrada: "2026-11-01" },
        });
        const nova = (await passagens()).find((p) => p.ativa)!;
        const r = await datas({ dataEntrada: "2026-10-15" }, ctx.gerente, nova.codigo);
        expect(r.status).toBe(400);
        expect(r.corpo.code ?? r.corpo.codigo).toBe("PARTICIPACOES_SOBREPOSTAS");
    });

    it("saiu e voltou no mesmo dia: corrigir só a entrada antiga não acusa cruzamento", async () => {
        await servidor.chamar("post", `/projetos/projeto-teste/membros/${participacao}/encerrar`, {
            usuario: ctx.gerente,
            corpo: { dataSaida: "2026-10-20" },
        });
        await servidor.chamar("post", "/projetos/projeto-teste/membros", {
            usuario: ctx.gerente,
            corpo: { codigoUsuario: ctx.membro.codigo, dataEntrada: "2026-10-20" },
        });
        expect((await datas({ dataEntrada: "2026-10-01" })).status).toBe(200);
    });

    it("participação inexistente: 404", async () => {
        expect((await datas({ dataEntrada: "2026-10-01" }, ctx.gerente, "nada")).status).toBe(404);
    });
});
