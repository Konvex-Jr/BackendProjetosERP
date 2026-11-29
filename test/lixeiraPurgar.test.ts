import LixeiraTarefas from "../source/useCases/tarefas/LixeiraTarefas";
import { DonoAnexo } from "../source/domain/enum/Anexo";
import GerirAnexos from "../source/useCases/anexos/GerirAnexos";
import { registrarMudanca } from "../source/useCases/tarefas/HistoricoTarefa";
import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";
import { autenticado } from "./papel";

const DIA = 86_400_000;
const AGORA = new Date("2026-12-10T12:00:00.000Z");

/** Sessão 32b: a rotina diária apaga de vez o que está na lixeira há mais de 7 dias. */
describe("LixeiraTarefas.purgar", () => {
    async function preparar() {
        const ctx = await criarContexto();
        const projeto = await criarProjeto(ctx.factory, ctx.membro);
        const velha = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-velha");
        const nova = await criarTarefa(ctx.factory, ctx.membro, projeto, "t-nova");
        const repo = ctx.factory.criarTarefaRepository();
        await registrarMudanca(ctx.factory, null, velha, ctx.membro.codigo);
        await repo.moverParaLixeira(velha.codigo, ctx.membro.codigo, new Date(AGORA.getTime() - 8 * DIA));
        await repo.moverParaLixeira(nova.codigo, ctx.membro.codigo, new Date(AGORA.getTime() - 6 * DIA));
        return { ...ctx, velha, nova, repo };
    }

    it("apaga a de 8 dias e mantém a de 6", async () => {
        const { factory, velha, nova, repo } = await preparar();
        expect(await new LixeiraTarefas(factory).purgar(AGORA)).toEqual({ apagadas: 1, falhas: 0 });
        expect(await repo.buscarNaLixeira(velha.codigo)).toBeNull();
        expect(await repo.listarCodigosPorProjeto(velha.projeto.codigo)).toEqual([nova.codigo]);
        expect(await repo.buscarNaLixeira(nova.codigo)).not.toBeNull();
    });

    it("o histórico da apagada fica, sem a tarefa", async () => {
        const { factory, velha } = await preparar();
        await new LixeiraTarefas(factory).purgar(AGORA);
        const eventos = (factory.criarTarefaEventoRepository() as any).eventos as any[];
        expect(eventos.filter((e) => e.titulo === velha.titulo).map((e) => e.codigoTarefa)).toEqual([null]);
    });

    it("apaga os anexos e os arquivos da tarefa", async () => {
        const { factory, velha, membro, repo } = await preparar();
        await repo.restaurar(velha.codigo);
        const a = await new GerirAnexos(factory).enviar(autenticado(membro), DonoAnexo.TAREFA, velha.codigo, {
            nome: "a.pdf",
            conteudo: Buffer.from("%PDF-1.4 a"),
        });
        await repo.moverParaLixeira(velha.codigo, membro.codigo, new Date(AGORA.getTime() - 8 * DIA));
        await new LixeiraTarefas(factory).purgar(AGORA);
        expect(await factory.criarAnexoRepository().listarPorDonos(DonoAnexo.TAREFA, [velha.codigo])).toHaveLength(0);
        expect(await factory.criarArmazenamentoAnexos().ler(a.arquivo)).toBeNull();
    });

    it("tarefa restaurada entre a lista e a transação não é apagada", async () => {
        const { factory, velha, repo } = await preparar();
        const listar = repo.listarCodigosNaLixeiraAntesDe.bind(repo);
        repo.listarCodigosNaLixeiraAntesDe = async (limite: Date) => {
            const codigos = await listar(limite);
            await repo.restaurar(velha.codigo);
            return codigos;
        };
        expect(await new LixeiraTarefas(factory).purgar(AGORA)).toEqual({ apagadas: 0, falhas: 0 });
        expect(await repo.buscarPorCodigo(velha.codigo)).not.toBeNull();
    });

    it("falha numa tarefa vai para o log e não para as outras", async () => {
        const { factory, repo, membro, velha } = await preparar();
        const outra = await criarTarefa(factory, membro, velha.projeto, "t-outra");
        await repo.moverParaLixeira(outra.codigo, membro.codigo, new Date(AGORA.getTime() - 9 * DIA));
        const original = repo.excluir.bind(repo);
        let primeira = true;
        repo.excluir = async (codigo: string) => {
            if (primeira) {
                primeira = false;
                throw new Error("disco cheio");
            }
            return original(codigo);
        };
        const log: string[] = [];
        expect(await new LixeiraTarefas(factory).purgar(AGORA, (m) => log.push(m))).toEqual({ apagadas: 1, falhas: 1 });
        expect(log[0]).toContain("disco cheio");
    });
});
