import ColunaProjeto from "../../domain/entity/ColunaProjeto";
import { PapelColuna } from "../../domain/enum/ColunaProjeto";
import Projeto from "../../domain/entity/Projeto";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { RegrasTarefa } from "../../shared/seguranca/regrasTarefa";

/** O que a mudança de coluna significa na aprovação (sessão 32a): quem é avisado depende disso. */
export type EfeitoNoQuadro = "pedido" | "aprovada" | "devolvida" | null;

const fixa = (c: ColunaProjeto) => c.papel === PapelColuna.ANALISE || c.papel === PapelColuna.CONCLUIDA;

/**
 * Para onde a tarefa vai quando alguém a solta em `pedido` saindo de `origem` (spec 32a, tabela da seção 4):
 * - mesma coluna: só a posição (`reordenar`);
 * - comum → comum: `mudarStatus`;
 * - comum → análise ou concluída: `mudarStatus`; cai na concluída só se `concluiDireto`, senão em análise (pedido);
 * - análise → concluída: `aprovar` (aprovada);
 * - análise → comum: `aprovar` (devolvida) ou `retirar` (o responsável retira o próprio pedido; quem só edita não tira);
 * - concluída → comum ou análise: `aprovar` (reabrir).
 * Sem a permissão: 403.
 */
export function destinoNoQuadro(
    projeto: Projeto,
    origem: ColunaProjeto,
    pedido: ColunaProjeto,
    regras: RegrasTarefa,
): { destino: ColunaProjeto; efeito: EfeitoNoQuadro } {
    const M = MENSAGENS_DE_ERRO.TAREFA;
    const exigir = (pode: boolean, mensagem: string) => {
        if (!pode) throw new ErroProibido(mensagem);
    };
    if (origem.codigo === pedido.codigo) {
        exigir(regras.reordenar, M.SEM_PERMISSAO_MOVER);
        return { destino: origem, efeito: null };
    }
    if (origem.papel === PapelColuna.CONCLUIDA) {
        exigir(regras.aprovar, M.SO_QUEM_APROVA_REABRE);
        return { destino: pedido, efeito: null };
    }
    if (origem.papel === PapelColuna.ANALISE) {
        if (pedido.papel === PapelColuna.CONCLUIDA) {
            exigir(regras.aprovar, M.SO_QUEM_APROVA);
            return { destino: pedido, efeito: "aprovada" };
        }
        exigir(regras.aprovar || regras.retirar, M.SEM_PERMISSAO_MOVER);
        return { destino: pedido, efeito: regras.aprovar ? "devolvida" : null };
    }
    exigir(regras.mudarStatus, M.SEM_PERMISSAO_MOVER);
    if (!fixa(pedido)) return { destino: pedido, efeito: null };
    if (pedido.papel === PapelColuna.CONCLUIDA && regras.concluiDireto) return { destino: pedido, efeito: null };
    return { destino: projeto.colunaEmAnalise, efeito: "pedido" };
}
