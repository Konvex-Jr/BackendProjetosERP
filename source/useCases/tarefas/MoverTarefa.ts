import { registrarMudanca } from "./HistoricoTarefa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import Usuario from "../../domain/entity/Usuario";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { hoje as hojeNoFuso } from "../../shared/datas";
import { RegrasTarefa } from "../../shared/seguranca/regrasTarefa";
import { avisarAprovacao } from "../avisos/registrarAvisos";
import { colunaDoProjeto } from "./colunaDoProjeto";
import { destinoNoQuadro } from "./destinoNoQuadro";

/**
 * Leva a tarefa para uma coluna do quadro do projeto (o status vem do papel da coluna) e, desde a 32a, para a
 * posição pedida (`antesDe`; nulo = fim). A regra da aprovação decide a coluna de verdade (`destinoNoQuadro`):
 * quem não aprova e solta em Concluído cai em Em análise, e aí a posição pedida não vale (entra no fim).
 * Tudo numa transação: coluna, posição e aviso saem juntos.
 */
export default class MoverTarefa {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(
        codigo: string,
        codigoColuna: string,
        regras: RegrasTarefa,
        opcoes: { antesDe?: string | null; hoje?: Date; quem?: Usuario | null } = {},
    ): Promise<Tarefa> {
        return this.factory.emTransacao(async (tx) => {
            const tarefas = tx.criarTarefaRepository();
            const t = await tarefas.buscarPorCodigo(codigo);
            if (!t) throw new ErroNaoEncontrado("Tarefa não encontrada.");
            const projeto = await tx.criarProjetoRepository().buscarPorCodigo(t.projeto.codigo);
            if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
            const pedido = colunaDoProjeto(projeto, codigoColuna);
            const { destino, efeito } = destinoNoQuadro(projeto, t.coluna, pedido, regras);
            let resultado = t;
            const antesDe = destino.codigo === pedido.codigo ? (opcoes.antesDe ?? null) : null;
            // Vai mudar de coluna e depois renumerar a de destino: trava ela primeiro, já para renumerar (sem deadlock).
            if (destino.codigo !== t.coluna.codigo && antesDe !== null) await tarefas.reservarColuna(projeto.codigo, destino.codigo);
            if (destino.codigo !== t.coluna.codigo) {
                resultado = t.naColuna(destino, opcoes.hoje ?? hojeNoFuso(), opcoes.quem ?? null);
                resultado.exigirConclusaoCoerente();
                resultado = await tarefas.editar(resultado);
            }
            if (destino.codigo === t.coluna.codigo || antesDe !== null) await tarefas.posicionar(codigo, antesDe);
            if (efeito) await avisarAprovacao(tx, efeito, resultado, projeto, opcoes.quem?.codigo ?? null);
            await registrarMudanca(tx, t, resultado, opcoes.quem?.codigo ?? null, efeito);
            return resultado;
        });
    }
}
