import Projeto from "../entity/Projeto";
import Tarefa from "../entity/Tarefa";
import StatusTarefa from "../enum/StatusTarefa";

/** Dados do certificado de uma pessoa num projeto (sessão 36). Datas em AAAA-MM-DD. */
export interface DadosCertificado {
    codigoProjeto: string;
    projeto: string;
    classe: string | null;
    pessoa: string;
    inicio: string;
    fim: string;
    /** Soma das horas estimadas das tarefas concluídas em que a pessoa era responsável (uma casa decimal). */
    horas: number;
    tarefasConcluidas: number;
    /** Concluídas sem horas estimadas: contam 0 na carga horária. */
    tarefasSemHoras: number;
    /** Até 5 títulos: mais horas primeiro, empate pelo título. */
    destaques: string[];
}

const MAX_DESTAQUES = 5;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Monta o certificado a partir do projeto e das tarefas fora da lixeira. `null` = a pessoa nunca esteve na equipe.
 * Período: menor entrada e maior saída da pessoa (saída em aberto = fim do projeto), limitados ao início e ao fim do
 * projeto; o fim também não passa de `hoje` (projeto concluído antes do prazo previsto).
 */
export function montarCertificado(projeto: Projeto, tarefas: Tarefa[], codigoUsuario: string, hoje?: Date): DadosCertificado | null {
    const minhas = projeto.participacoes.filter((p) => p.usuario.codigo === codigoUsuario);
    if (!minhas.length) return null;

    const ms = (d: Date) => d.getTime();
    const entrada = Math.min(...minhas.map((p) => ms(p.dataEntrada)));
    const saida = minhas.some((p) => p.dataSaida === null) ? ms(projeto.dataFim) : Math.max(...minhas.map((p) => ms(p.dataSaida!)));
    const inicio = new Date(Math.min(Math.max(entrada, ms(projeto.dataInicio)), ms(projeto.dataFim)));
    const teto = hoje ? Math.min(ms(projeto.dataFim), ms(hoje)) : ms(projeto.dataFim);
    const fim = new Date(Math.max(Math.min(saida, teto), ms(inicio)));

    const concluidas = tarefas.filter((t) => t.status === StatusTarefa.CONCLUIDA && t.responsaveis.some((r) => r.codigo === codigoUsuario));
    const horasDe = (t: Tarefa) => (t.horasEstimadas == null ? 0 : Number(t.horasEstimadas));
    const decimos = concluidas.reduce((soma, t) => soma + Math.round(horasDe(t) * 10), 0);
    const destaques = [...concluidas]
        .sort((a, b) => horasDe(b) - horasDe(a) || a.titulo.localeCompare(b.titulo, "pt-BR"))
        .slice(0, MAX_DESTAQUES)
        .map((t) => t.titulo);

    return {
        codigoProjeto: projeto.codigo,
        projeto: projeto.nome,
        classe: projeto.classe?.nome ?? null,
        pessoa: minhas[0].usuario.nome,
        inicio: iso(inicio),
        fim: iso(fim),
        horas: decimos / 10,
        tarefasConcluidas: concluidas.length,
        tarefasSemHoras: concluidas.filter((t) => t.horasEstimadas == null).length,
        destaques,
    };
}
