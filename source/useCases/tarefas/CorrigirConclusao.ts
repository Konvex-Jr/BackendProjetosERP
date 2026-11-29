import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { hoje as hojeNoFuso } from "../../shared/datas";
import { registrarMudanca } from "./HistoricoTarefa";

/** Corrige a data em que a tarefa foi concluída (esquecimento de marcar na hora). Quem concluiu não muda. */
export default class CorrigirConclusao {
    constructor(private readonly factory: RepositoryFactoryInterface) {}
    async execute(codigo: string, data: Date, hoje = hojeNoFuso(), codigoAutor: string | null = null): Promise<Tarefa> {
        return this.factory.emTransacao(async (tx) => {
            const tarefas = tx.criarTarefaRepository();
            const tarefa = await tarefas.buscarPorCodigo(codigo);
            if (!tarefa) throw new ErroNaoEncontrado("Tarefa não encontrada.");
            const corrigida = await tarefas.editar(tarefa.comDataConclusao(data, hoje));
            await registrarMudanca(tx, tarefa, corrigida, codigoAutor);
            return corrigida;
        });
    }
}
