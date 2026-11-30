import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import Usuario from "../../domain/entity/Usuario";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { hoje as hojeNoFuso } from "../../shared/datas";
import { RegrasTarefa } from "../../shared/seguranca/regrasTarefa";
import MoverTarefa from "./MoverTarefa";

/**
 * Concluir/reabrir pelo status (botão da ficha e quadro da tela Tarefas). Toda tarefa tem projeto: o status
 * escolhe a coluna (a atual, se já serve) e segue a mesma regra do quadro (sessão 32a: concluir pode virar pedido).
 */
export default class AlterarStatusTarefa {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(
        codigo: string,
        status: StatusTarefa,
        regras: RegrasTarefa,
        hoje = hojeNoFuso(),
        quem: Usuario | null = null,
        statusEsperado?: StatusTarefa,
    ): Promise<Tarefa> {
        if (!Object.values(StatusTarefa).includes(status)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.STATUS_INVALIDO, "STATUS_TAREFA_INVALIDO");
        }
        if (statusEsperado !== undefined && !Object.values(StatusTarefa).includes(statusEsperado)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.STATUS_ESPERADO_INVALIDO, "STATUS_ESPERADO_INVALIDO");
        }
        const t = await this.factory.criarTarefaRepository().buscarPorCodigo(codigo);
        if (!t) throw new ErroNaoEncontrado("Tarefa não encontrada.");
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(t.projeto.codigo);
        if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        const coluna = projeto.colunaParaStatus(status, t.coluna);
        // Mesmo status (mesma coluna): nada muda; sem isso o cartão ia para o fim da coluna.
        if (t.coluna && coluna.codigo === t.coluna.codigo) {
            if (statusEsperado !== undefined && t.status !== statusEsperado) {
                throw new ErroConflito(MENSAGENS_DE_ERRO.TAREFA.TAREFA_MUDOU, "TAREFA_MUDOU");
            }
            return t;
        }
        // `statusEsperado` é conferido de novo dentro da transação, com a tarefa travada.
        return new MoverTarefa(this.factory).execute(codigo, coluna.codigo, regras, { hoje, quem, statusEsperado });
    }
}
