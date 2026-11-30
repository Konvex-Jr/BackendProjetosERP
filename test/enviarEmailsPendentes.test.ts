import Usuario from "../source/domain/entity/Usuario";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import EnviarEmailsPendentes from "../source/useCases/avisos/EnviarEmailsPendentes";
import { criarContexto, criarProjeto, criarTarefa, dataFim } from "./fixtures";
import { comPapel } from "./papel";

const AGORA = new Date("2026-10-20T12:00:00.000Z");
/** Véspera e dia seguinte do `dataFim` das fixtures (30/10). */
const VESPERA = new Date("2026-10-29T12:00:00.000Z");
const DIA_SEGUINTE = new Date("2026-10-31T12:00:00.000Z");

async function cenario() {
    const ctx = await criarContexto();
    const projeto = await criarProjeto(ctx.factory, ctx.membro);
    const tarefa = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-env");
    const fila = ctx.factory.criarEmailPendenteRepository();
    const enfileirar = (tipo: any = "tarefa_recebida", codigoUsuario = ctx.membro.codigo, diaPrazo: Date | null = null) =>
        fila.enfileirar([{ codigoUsuario, tipo, codigoTarefa: tarefa.codigo, codigoAutor: ctx.gerente.codigo, diaPrazo }]);
    const envio = new EnviarEmailsPendentes(ctx.factory, "https://erp.exemplo.com");
    return { ...ctx, projeto, tarefa, fila, enfileirar, envio, enviados: ctx.factory.envioEmail.enviados };
}

describe("EnviarEmailsPendentes", () => {
    it("envia, marca e não reenvia", async () => {
        const { envio, enfileirar, enviados, membro } = await cenario();
        await enfileirar();
        expect(await envio.processar(AGORA)).toEqual({ enviados: 1, descartados: 0, falhas: 0 });
        expect(enviados).toHaveLength(1);
        expect(enviados[0].para).toBe(membro.email);
        expect(enviados[0].assunto).toContain("Tarefa de Teste");
        expect(await envio.processar(AGORA)).toEqual({ enviados: 0, descartados: 0, falhas: 0 });
        expect(enviados).toHaveLength(1);
    });

    it("descarta quando a pessoa desligou os e-mails", async () => {
        const { envio, enfileirar, enviados, membro, factory } = await cenario();
        await factory.criarUsuarioRepository().definirAvisosEmail(membro.codigo, false);
        await enfileirar();
        expect(await envio.processar(AGORA)).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        expect(enviados).toHaveLength(0);
    });

    it("descarta quando a pessoa não vê o projeto por inteiro", async () => {
        const { envio, enfileirar, enviados, senioridade, factory } = await cenario();
        const fora = comPapel(new Usuario("Fora", "fora@konvex.com.br", true, "h", senioridade, "usr-fora"), "membro");
        await factory.criarUsuarioRepository().criar(fora);
        await enfileirar("tarefa_recebida", fora.codigo);
        expect(await envio.processar(AGORA)).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        expect(enviados).toHaveLength(0);
    });

    it("descarta tarefa na lixeira", async () => {
        const { envio, enfileirar, enviados, tarefa, membro, factory } = await cenario();
        await factory.criarTarefaRepository().moverParaLixeira(tarefa.codigo, membro.codigo, AGORA);
        await enfileirar();
        expect(await envio.processar(AGORA)).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        expect(enviados).toHaveLength(0);
    });

    it("e-mail de prazo: envia com o prazo igual e descarta com o prazo mudado ou concluída", async () => {
        const { envio, enfileirar, enviados, tarefa, factory } = await cenario();
        await enfileirar("tarefa_vence_amanha", undefined, dataFim);
        expect(await envio.processar(VESPERA)).toMatchObject({ enviados: 1 });
        await enfileirar("tarefa_atrasou", undefined, new Date("2026-10-29T00:00:00.000Z"));
        expect(await envio.processar(VESPERA)).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        await factory.criarTarefaRepository().editar(tarefa.comStatus(StatusTarefa.ANALISE, null, null));
        await enfileirar("tarefa_atrasou", undefined, dataFim);
        expect(await envio.processar(DIA_SEGUINTE)).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        expect(enviados).toHaveLength(1);
    });

    it("e-mail de prazo de outro dia (fila parada) é descartado", async () => {
        const { envio, enfileirar, enviados } = await cenario();
        await enfileirar("tarefa_vence_amanha", undefined, dataFim);
        // Dois dias antes do prazo: "vence amanhã" não é verdade.
        expect(await envio.processar(new Date("2026-10-28T12:00:00.000Z"))).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        await enfileirar("tarefa_atrasou", undefined, dataFim);
        // Dois dias depois do prazo: "venceu ontem" não é verdade.
        expect(await envio.processar(new Date("2026-11-01T12:00:00.000Z"))).toEqual({ enviados: 0, descartados: 1, falhas: 0 });
        expect(enviados).toHaveLength(0);
    });

    it("e-mail de prazo conta o dia em São Paulo", async () => {
        const { envio, enfileirar, enviados } = await cenario();
        await enfileirar("tarefa_atrasou", undefined, dataFim);
        // 31/10 às 23h em São Paulo (02h UTC de 01/11): ainda é o dia seguinte ao prazo.
        expect(await envio.processar(new Date("2026-11-01T02:00:00.000Z"))).toMatchObject({ enviados: 1 });
        expect(enviados).toHaveLength(1);
    });

    it("link com o projeto e nome de exibição do autor", async () => {
        const { envio, enfileirar, enviados, tarefa, projeto, gerente, factory } = await cenario();
        const repo = factory.criarUsuarioRepository();
        const original = repo.buscarPorCodigo.bind(repo);
        jest.spyOn(repo, "buscarPorCodigo").mockImplementation(async (c: string) => {
            const u = await original(c);
            return u && c === gerente.codigo
                ? (Object.assign(Object.create(Object.getPrototypeOf(u)), u, { nomeExibicao: "Gê" }) as Usuario)
                : u;
        });
        await enfileirar("tarefa_para_aprovar");
        await envio.processar(AGORA);
        expect(enviados[0].texto).toContain(`/#/tarefas?tarefa=${tarefa.codigo}&projeto=${projeto.codigo}`);
        expect(enviados[0].texto).toContain("Gê pediu a sua aprovação.");
    });

    it("falha 5 vezes: descarta na quinta, sem corpo no log", async () => {
        const { envio, enfileirar, enviados, factory } = await cenario();
        factory.envioEmail.falhar = true;
        const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
        await enfileirar();
        let falhas = 0;
        let descartados = 0;
        for (let i = 0; i < 6; i++) {
            const r = await envio.processar(AGORA);
            falhas += r.falhas;
            descartados += r.descartados;
        }
        expect({ falhas, descartados }).toEqual({ falhas: 5, descartados: 1 });
        expect(log).toHaveBeenCalledTimes(1);
        expect(String(log.mock.calls[0][0])).not.toContain("@");
        log.mockRestore();
        expect(enviados).toHaveLength(0);
    });

    it("limpar apaga o que tem mais de 30 dias", async () => {
        const { envio, enfileirar } = await cenario();
        await enfileirar();
        await envio.processar(AGORA);
        expect(await envio.limpar(new Date("2026-10-25T00:00:00.000Z"))).toBe(0);
        expect(await envio.limpar(new Date("2026-12-01T00:00:00.000Z"))).toBe(1);
    });

    it("erro ao montar o 2º não desfaz o 1º nem trava o 3º", async () => {
        const { envio, enviados, tarefa, factory, membro, gerente, senioridade, fila } = await cenario();
        const ruim = comPapel(new Usuario("Ruim", "ruim@konvex.com.br", true, "h", senioridade, "usr-ruim"), "membro");
        await factory.criarUsuarioRepository().criar(ruim);
        const novo = (codigoUsuario: string) => ({
            codigoUsuario,
            tipo: "tarefa_recebida" as const,
            codigoTarefa: tarefa.codigo,
            codigoAutor: gerente.codigo,
            diaPrazo: null,
        });
        await fila.enfileirar([novo(membro.codigo)]);
        await fila.enfileirar([novo(ruim.codigo)]);
        await fila.enfileirar([novo(membro.codigo)]);
        const repo = factory.criarUsuarioRepository();
        const original = repo.buscarPorCodigo.bind(repo);
        jest.spyOn(repo, "buscarPorCodigo").mockImplementation(async (c: string) => {
            if (c === ruim.codigo) throw new Error("banco caiu");
            return original(c);
        });
        const r = await envio.processar(AGORA);
        expect(r).toMatchObject({ enviados: 2, falhas: 1 });
        expect(enviados).toHaveLength(2);
        const r2 = await envio.processar(AGORA);
        expect(r2).toMatchObject({ enviados: 0, falhas: 1 });
        expect(enviados).toHaveLength(2);
    });
});
