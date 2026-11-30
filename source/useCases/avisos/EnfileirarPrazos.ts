import { NovoEmail } from "../../domain/interfaces/EmailPendenteRepositoryInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { noDia } from "../../domain/service/ocupacao";

const DIA_MS = 86_400_000;

/**
 * Sessão 32c: pela rotina diária, pede o e-mail de prazo de cada responsável: "vence amanhã" (prazo = hoje + 1) e
 * "atrasou" (prazo = hoje - 1). Só tarefa aberta (nem concluída nem em análise), fora da lixeira, de projeto ativo.
 * O índice único da fila ignora o pedido repetido (mesmo tipo, tarefa, pessoa e dia do prazo). O envio reconfere tudo.
 */
export default class EnfileirarPrazos {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    /** `hoje` = dia de São Paulo à meia-noite UTC. Devolve quantos e-mails foram pedidos (os repetidos o índice ignora). */
    async executar(hoje: Date): Promise<number> {
        const amanha = new Date(hoje.getTime() + DIA_MS);
        const ontem = new Date(hoje.getTime() - DIA_MS);
        const tarefas = await this.factory.criarTarefaRepository().listarComPrazoEm([amanha, ontem]);
        const itens: NovoEmail[] = [];
        for (const t of tarefas) {
            if (!t.projeto.ativo) continue;
            const diaPrazo = noDia(t.dataFim);
            const tipo = diaPrazo.getTime() === noDia(amanha).getTime() ? "tarefa_vence_amanha" : "tarefa_atrasou";
            for (const r of t.responsaveis) {
                itens.push({ codigoUsuario: r.codigo, tipo, codigoTarefa: t.codigo, codigoAutor: null, diaPrazo });
            }
        }
        if (itens.length) await this.factory.criarEmailPendenteRepository().enfileirar(itens);
        return itens.length;
    }
}
