import Capacitacao from "../entity/Capacitacao";
import Tarefa from "../entity/Tarefa";
import StatusProjeto from "../enum/StatusProjeto";
import StatusTarefa from "../enum/StatusTarefa";
import { TarefaParaContagem, contarOcupacao, noDia, segundaDaSemana, tarefasDaContagem } from "./ocupacao";

const DIA = 24 * 60 * 60 * 1000;

/** Máximo de itens em `acao` (o número do sininho conta todos). */
export const MAXIMO_ACAO = 30;

export interface TarefaDoAviso {
    codigo: string;
    titulo: string;
    dataFim: string;
    projeto: { codigo: string; nome: string };
}

export interface PessoaDoAviso {
    codigo: string;
    nome: string;
    foto: string | null;
}

export interface CapacitacaoDoAviso {
    codigo: string;
    titulo: string;
    data: string;
    hora: string;
}

/** Pedido de período como o sininho o mostra (sessão 34a). Datas `AAAA-MM-DD`, como as demais do sininho. */
export interface PedidoDoAviso {
    codigo: string;
    area: { codigo: string; nome: string };
    cargo: { codigo: string; nome: string } | null;
    inicio: string;
    fim: string;
}

/** Pedido de período pendente que quem lê pode decidir agora (sessão 34a); leva ao perfil de `pessoa`. */
export interface PeriodoParaAprovar {
    motivo: "periodo_para_aprovar";
    pessoa: PessoaDoAviso;
    pedido: PedidoDoAviso;
    pedidoEm: string;
}

/** Item de "Precisa de você" (sessão 32c, spec 5.1). */
export type ItemAcao =
    | PeriodoParaAprovar
    | { motivo: "atrasada"; dias: number; tarefa: TarefaDoAviso }
    | { motivo: "para_aprovar"; pedidoPor: PessoaDoAviso | null; pedidoEm: string; tarefa: TarefaDoAviso; podeAprovar: true }
    | { motivo: "vence_hoje" | "vence_amanha"; tarefa: TarefaDoAviso }
    | { motivo: "capacitacao"; quando: "hoje" | "amanha"; capacitacao: CapacitacaoDoAviso };

/** Pedido de aprovação já conferido (tarefa em análise, acesso completo e regra `aprovar` valendo agora). */
export interface PedidoParaAprovar {
    tarefa: Tarefa;
    pedidoPor: PessoaDoAviso | null;
    pedidoEm: Date;
}

const iso = (d: Date) => noDia(d).toISOString().slice(0, 10);

export function tarefaDoAviso(t: Tarefa): TarefaDoAviso {
    return { codigo: t.codigo, titulo: t.titulo, dataFim: iso(t.dataFim), projeto: { codigo: t.projeto.codigo, nome: t.projeto.nome } };
}

const porTitulo = (a: Tarefa, b: Tarefa) => a.titulo.localeCompare(b.titulo, "pt-BR") || a.codigo.localeCompare(b.codigo);

/**
 * Lista completa de "Precisa de você", já ordenada: atrasadas (mais antigas primeiro), para aprovar (pedido mais
 * antigo primeiro; tarefas e depois períodos), vence hoje, vence amanhã (por título) e capacitações (hoje antes de amanhã). Quem corta em 30
 * é o caso de uso. Tarefa em análise não é atrasada nem vence (espera o aceite); tarefa que a pessoa aprova
 * aparece uma vez só, como "para aprovar".
 */
export function montarAcao(e: {
    codigoUsuario: string;
    hoje: Date;
    tarefas: Tarefa[];
    paraAprovar: PedidoParaAprovar[];
    /** Pedidos de período já conferidos (pendentes e que a pessoa pode decidir). */
    periodosParaAprovar?: PeriodoParaAprovar[];
    capacitacoes: Capacitacao[];
}): ItemAcao[] {
    const hojeDia = noDia(e.hoje).getTime();
    const amanha = hojeDia + DIA;
    const aprovar = new Set(e.paraAprovar.map((p) => p.tarefa.codigo));
    const minhas = e.tarefas.filter(
        (t) =>
            t.status !== StatusTarefa.CONCLUIDA &&
            t.status !== StatusTarefa.ANALISE &&
            t.projeto.status !== StatusProjeto.CONCLUIDO &&
            t.projeto.status !== StatusProjeto.ARQUIVADO &&
            t.responsaveis.some((r) => r.codigo === e.codigoUsuario) &&
            !aprovar.has(t.codigo),
    );
    const fim = (t: Tarefa) => noDia(t.dataFim).getTime();
    const atrasadas = minhas.filter((t) => fim(t) < hojeDia).sort((a, b) => fim(a) - fim(b) || porTitulo(a, b));
    const hoje = minhas.filter((t) => fim(t) === hojeDia).sort(porTitulo);
    const doAmanha = minhas.filter((t) => fim(t) === amanha).sort(porTitulo);

    const itens: ItemAcao[] = [];
    for (const t of atrasadas) itens.push({ motivo: "atrasada", dias: Math.round((hojeDia - fim(t)) / DIA), tarefa: tarefaDoAviso(t) });
    const pedidos = [...e.paraAprovar].sort((a, b) => a.pedidoEm.getTime() - b.pedidoEm.getTime());
    for (const p of pedidos) {
        itens.push({
            motivo: "para_aprovar",
            pedidoPor: p.pedidoPor,
            pedidoEm: p.pedidoEm.toISOString(),
            tarefa: tarefaDoAviso(p.tarefa),
            podeAprovar: true,
        });
    }
    itens.push(...[...(e.periodosParaAprovar ?? [])].sort((a, b) => a.pedidoEm.localeCompare(b.pedidoEm)));
    for (const t of hoje) itens.push({ motivo: "vence_hoje", tarefa: tarefaDoAviso(t) });
    for (const t of doAmanha) itens.push({ motivo: "vence_amanha", tarefa: tarefaDoAviso(t) });

    const capacitacoes = e.capacitacoes
        .filter((c) => {
            const dia = noDia(c.data).getTime();
            return dia >= hojeDia && dia <= amanha && !!c.inscricaoDe(e.codigoUsuario);
        })
        .sort((a, b) => noDia(a.data).getTime() - noDia(b.data).getTime() || a.hora.localeCompare(b.hora));
    for (const c of capacitacoes) {
        itens.push({
            motivo: "capacitacao",
            quando: noDia(c.data).getTime() === hojeDia ? "hoje" : "amanha",
            capacitacao: { codigo: c.codigo, titulo: c.titulo, data: iso(c.data), hora: c.hora },
        });
    }
    return itens;
}

/**
 * Carga de cada pessoa na semana de hoje (segunda a domingo): `abertas` da contagem da 32b mais as atrasadas com
 * prazo antes da segunda (essas não entram em `abertas`, mas seguem pedindo trabalho).
 */
export function cargaDaSemana(tarefas: TarefaParaContagem[], codigosUsuarios: string[], hoje: Date): Map<string, number> {
    const segunda = segundaDaSemana(hoje);
    const domingo = new Date(segunda.getTime() + 6 * DIA);
    const contagens = contarOcupacao(tarefas, new Map(), codigosUsuarios, segunda, domingo, hoje);
    const carga = new Map<string, number>();
    for (const c of contagens) {
        let antigas = 0;
        for (const t of tarefas) {
            if (noDia(t.dataFim).getTime() >= segunda.getTime()) continue;
            if (tarefasDaContagem(t, c.codigoUsuario, segunda, domingo, hoje).atrasada) antigas++;
        }
        carga.set(c.codigoUsuario, c.abertas + antigas);
    }
    return carga;
}

/** Pessoas com carga acima do limite (igual ao limite não entra), maior carga primeiro, empate por nome. */
export function equipeSobrecarregada(
    pessoas: PessoaDoAviso[],
    carga: Map<string, number>,
    limite: number,
): (PessoaDoAviso & { carga: number })[] {
    return pessoas
        .map((p) => ({ ...p, carga: carga.get(p.codigo) ?? 0 }))
        .filter((p) => p.carga > limite)
        .sort((a, b) => b.carga - a.carga || a.nome.localeCompare(b.nome, "pt-BR"));
}
