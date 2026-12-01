import Tarefa from "../entity/Tarefa";
import { NovoEvento } from "../entity/EventoTarefa";
import { PapelColuna } from "../enum/ColunaProjeto";
import { noDia } from "./ocupacao";

/** O que a mudança de coluna significa na aprovação (mesmo tipo de `destinoNoQuadro`). */
type Efeito = "pedido" | "aprovada" | "devolvida" | null;

const dia = (d: Date | null) => (d ? noDia(d).toISOString().slice(0, 10) : null);
const codigos = (t: Tarefa) => t.responsaveis.map((r) => r.codigo);

/** Evento da mudança de coluna (spec 32b, seção 4). Mesma coluna (só a posição) não gera evento. */
function eventoDeColuna(antes: Tarefa, depois: Tarefa, efeito: Efeito): NovoEvento | null {
    if (antes.coluna.codigo === depois.coluna.codigo) return null;
    const dados = { colunaDe: antes.coluna.codigo, colunaPara: depois.coluna.codigo };
    if (efeito === "pedido") return { tipo: "enviada_analise", dados };
    if (efeito === "aprovada") return { tipo: "aprovada", dados };
    if (efeito === "devolvida") return { tipo: "devolvida", dados };
    if (depois.coluna.papel === PapelColuna.CONCLUIDA) return { tipo: "concluida", dados };
    if (antes.coluna.papel === PapelColuna.CONCLUIDA) return { tipo: "reaberta", dados };
    return { tipo: "movida", dados };
}

/** Um evento por item do checklist que mudou (na ordem: itens que ficaram, depois retirados, depois incluídos). */
function eventosDoChecklist(antes: Tarefa, depois: Tarefa): NovoEvento[] {
    const eventos: NovoEvento[] = [];
    const novos = new Map(depois.checklist.map((i) => [i.codigo, i]));
    const retirados: NovoEvento[] = [];
    for (const a of antes.checklist) {
        const d = novos.get(a.codigo);
        if (!d) {
            retirados.push({ tipo: "checklist", dados: { acao: "retirado", item: a.codigo, antes: a.texto } });
            continue;
        }
        if (a.texto !== d.texto)
            eventos.push({ tipo: "checklist", dados: { acao: "renomeado", item: a.codigo, antes: a.texto, depois: d.texto } });
        if (a.feito !== d.feito)
            eventos.push({ tipo: "checklist", dados: { acao: d.feito ? "marcado" : "desmarcado", item: a.codigo, texto: d.texto } });
        const ra = a.responsavel?.codigo ?? null;
        const rd = d.responsavel?.codigo ?? null;
        if (ra !== rd)
            eventos.push({ tipo: "checklist", dados: { acao: "responsavel", item: a.codigo, texto: d.texto, antes: ra, depois: rd } });
    }
    const jaEram = new Set(antes.checklist.map((i) => i.codigo));
    const incluidos: NovoEvento[] = depois.checklist
        .filter((i) => !jaEram.has(i.codigo))
        .map((i) => ({ tipo: "checklist", dados: { acao: "incluido", item: i.codigo, depois: i.texto } }));
    return [...eventos, ...retirados, ...incluidos];
}

/**
 * Eventos de uma gravação da tarefa (spec 32b, seção 4). `antes` nulo = tarefa nova (só `criada`).
 * Só a posição dentro da mesma coluna não gera evento.
 */
export function eventosDaMudanca(antes: Tarefa | null, depois: Tarefa, efeito: Efeito): NovoEvento[] {
    if (!antes) {
        const criada: NovoEvento = {
            tipo: "criada",
            dados: {
                coluna: depois.coluna.codigo,
                responsaveis: codigos(depois),
                dataInicio: dia(depois.dataInicio),
                dataFim: dia(depois.dataFim),
            },
        };
        // Nasceu em Em análise (pedido) ou em Concluído (quem aprova): os relatórios contam esse segundo evento.
        const papel = depois.coluna.papel;
        if (papel === PapelColuna.ANALISE) return [criada, { tipo: "enviada_analise", dados: { colunaPara: depois.coluna.codigo } }];
        if (papel === PapelColuna.CONCLUIDA) return [criada, { tipo: "concluida", dados: { colunaPara: depois.coluna.codigo } }];
        return [criada];
    }
    const eventos: NovoEvento[] = [];
    const coluna = eventoDeColuna(antes, depois, efeito);
    if (coluna) eventos.push(coluna);
    if (dia(antes.dataInicio) !== dia(depois.dataInicio) || dia(antes.dataFim) !== dia(depois.dataFim)) {
        eventos.push({
            tipo: "prazo",
            dados: {
                antes: { dataInicio: dia(antes.dataInicio), dataFim: dia(antes.dataFim) },
                depois: { dataInicio: dia(depois.dataInicio), dataFim: dia(depois.dataFim) },
            },
        });
    }
    const eram = new Set(codigos(antes));
    const sao = new Set(codigos(depois));
    const incluidos = [...sao].filter((c) => !eram.has(c));
    const retirados = [...eram].filter((c) => !sao.has(c));
    if (incluidos.length || retirados.length) eventos.push({ tipo: "responsaveis", dados: { incluidos, retirados } });
    const concluidaNasDuas = antes.dataConclusao && depois.dataConclusao && antes.coluna.codigo === depois.coluna.codigo;
    if (concluidaNasDuas && dia(antes.dataConclusao) !== dia(depois.dataConclusao)) {
        eventos.push({ tipo: "conclusao_corrigida", dados: { antes: dia(antes.dataConclusao), depois: dia(depois.dataConclusao) } });
    }
    if (antes.titulo !== depois.titulo) eventos.push({ tipo: "titulo", dados: { antes: antes.titulo, depois: depois.titulo } });
    if ((antes.descricao ?? null) !== (depois.descricao ?? null)) {
        eventos.push({ tipo: "descricao", dados: { antes: antes.descricao ?? null, depois: depois.descricao ?? null } });
    }
    eventos.push(...eventosDoChecklist(antes, depois));
    // Sessão 33a: campos do cronograma.
    if (antes.codigoFase !== depois.codigoFase)
        eventos.push({ tipo: "fase", dados: { antes: antes.codigoFase, depois: depois.codigoFase } });
    if (antes.prontoQuando !== depois.prontoQuando) {
        eventos.push({ tipo: "pronto_quando", dados: { antes: antes.prontoQuando, depois: depois.prontoQuando } });
    }
    if (antes.horasEstimadas !== depois.horasEstimadas) {
        eventos.push({ tipo: "horas", dados: { antes: antes.horasEstimadas, depois: depois.horasEstimadas } });
    }
    const incluidas = depois.dependeDe.filter((c) => !antes.dependeDe.includes(c));
    const retiradas = antes.dependeDe.filter((c) => !depois.dependeDe.includes(c));
    if (incluidas.length || retiradas.length) eventos.push({ tipo: "dependencias", dados: { incluidas, retiradas } });
    // Sessão 33b.
    const reqIncluidos = depois.requisitos.filter((c) => !antes.requisitos.includes(c));
    const reqRetirados = antes.requisitos.filter((c) => !depois.requisitos.includes(c));
    if (reqIncluidos.length || reqRetirados.length) {
        eventos.push({ tipo: "requisitos", dados: { incluidos: reqIncluidos, retirados: reqRetirados } });
    }
    return eventos;
}
