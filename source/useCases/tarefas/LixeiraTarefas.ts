import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import { DonoAnexo } from "../../domain/enum/Anexo";
import GerirAnexos from "../anexos/GerirAnexos";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { regrasTarefa } from "../../shared/seguranca/regrasTarefa";
import { exigirAcessoCompleto } from "../../shared/seguranca/visibilidadeProjetos";
import { contextosDasTarefas } from "./contextoTarefa";
import { registrarEvento } from "./HistoricoTarefa";

/** Dias que a tarefa fica na lixeira antes de ser apagada de vez (usuário, 28/11). */
export const DIAS_NA_LIXEIRA = 7;
const DIA = 86_400_000;

export interface ItemLixeira {
    codigo: string;
    titulo: string;
    excluidaEm: Date;
    excluidaPor: { codigo: string; nome: string } | null;
    ate: Date;
    podeRestaurar: boolean;
}

const ate = (excluidaEm: Date) => new Date(excluidaEm.getTime() + DIAS_NA_LIXEIRA * DIA);

/**
 * Lixeira das tarefas (sessão 32b, spec seção 5). Excluir manda para a lixeira (concluída não vai); por 7 dias quem
 * excluiu ou quem pode editar a tarefa restaura; depois a rotina diária apaga de vez, com anexos e comentários (o
 * histórico fica, sem a tarefa).
 */
export default class LixeiraTarefas {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    /** Quem chama já conferiu `regras.editar`. */
    async excluir(usuario: UsuarioAutenticado, tarefa: Tarefa, agora = new Date()): Promise<{ ok: true; ate: Date }> {
        if (tarefa.status === StatusTarefa.CONCLUIDA) {
            throw new ErroConflito(MENSAGENS_DE_ERRO.TAREFA.CONCLUIDA_NAO_EXCLUI, "TAREFA_CONCLUIDA_NAO_EXCLUI");
        }
        await this.factory.emTransacao(async (tx) => {
            await tx.criarTarefaRepository().moverParaLixeira(tarefa.codigo, usuario.codigo, agora);
            await registrarEvento(tx, tarefa, usuario.codigo, { tipo: "excluida", dados: {} });
        });
        return { ok: true, ate: ate(agora) };
    }

    async listar(usuario: UsuarioAutenticado, codigoProjeto: string): Promise<ItemLixeira[]> {
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(codigoProjeto);
        if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        exigirAcessoCompleto(usuario, projeto);
        // Passado o prazo, a tarefa já não está na lixeira para ninguém (a limpeza diária só a apaga depois).
        const agora = Date.now();
        const itens = (await this.factory.criarTarefaRepository().listarLixeira(codigoProjeto)).filter(
            (i) => ate(i.excluidaEm).getTime() > agora,
        );
        const nomes = new Map((await this.factory.criarUsuarioRepository().listar()).map((u) => [u.codigo, u.nome]));
        const contexto = await contextosDasTarefas(
            this.factory,
            itens.map((i) => i.tarefa),
        );
        return itens.map((i) => ({
            codigo: i.tarefa.codigo,
            titulo: i.tarefa.titulo,
            excluidaEm: i.excluidaEm,
            excluidaPor: i.codigoExcluidaPor ? { codigo: i.codigoExcluidaPor, nome: nomes.get(i.codigoExcluidaPor) ?? "" } : null,
            ate: ate(i.excluidaEm),
            podeRestaurar:
                i.codigoExcluidaPor === usuario.codigo || regrasTarefa(usuario, i.tarefa, projeto, contexto(i.tarefa, projeto)).editar,
        }));
    }

    /** Quem excluiu (com acesso completo ao projeto) ou quem pode editar a tarefa. Não revalida o que não mudou. */
    async restaurar(usuario: UsuarioAutenticado, codigo: string): Promise<Tarefa> {
        const repo = this.factory.criarTarefaRepository();
        const item = await repo.buscarNaLixeira(codigo);
        if (!item || ate(item.excluidaEm).getTime() <= Date.now()) throw new ErroNaoEncontrado("Tarefa não encontrada na lixeira.");
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(item.tarefa.projeto.codigo);
        if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        exigirAcessoCompleto(usuario, projeto);
        const contexto = await contextosDasTarefas(this.factory, [item.tarefa]);
        const pode =
            item.codigoExcluidaPor === usuario.codigo || regrasTarefa(usuario, item.tarefa, projeto, contexto(item.tarefa, projeto)).editar;
        if (!pode) throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.SEM_PERMISSAO_RESTAURAR);
        await this.factory.emTransacao(async (tx) => {
            await tx.criarTarefaRepository().restaurar(codigo);
            await registrarEvento(tx, item.tarefa, usuario.codigo, { tipo: "restaurada", dados: {} });
        });
        return (await repo.buscarPorCodigo(codigo))!;
    }

    /**
     * Esvaziar a lixeira do projeto (usuário, 29/11): apaga de vez, na hora, as que a pessoa pode restaurar (as que ela
     * excluiu ou as que ela pode editar); as outras ficam. Quem não abre o projeto: 403.
     */
    async esvaziar(usuario: UsuarioAutenticado, codigoProjeto: string): Promise<{ apagadas: number; mantidas: number }> {
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(codigoProjeto);
        if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        exigirAcessoCompleto(usuario, projeto);
        const itens = await this.factory.criarTarefaRepository().listarLixeira(codigoProjeto);
        const contexto = await contextosDasTarefas(
            this.factory,
            itens.map((i) => i.tarefa),
        );
        let apagadas = 0;
        let mantidas = 0;
        // Tudo que está na lixeira agora (limite um instante à frente) e ainda estiver lá ao travar.
        const limite = new Date(Date.now() + 1);
        for (const i of itens) {
            const pode =
                i.codigoExcluidaPor === usuario.codigo || regrasTarefa(usuario, i.tarefa, projeto, contexto(i.tarefa, projeto)).editar;
            if (!pode) {
                mantidas++;
                continue;
            }
            if (await this.apagarDeVez(i.tarefa.codigo, limite)) apagadas++;
        }
        return { apagadas, mantidas };
    }

    /** Apaga de vez numa transação, se ainda estiver na lixeira desde antes de `limite`; arquivos só depois do COMMIT. */
    private async apagarDeVez(codigo: string, limite: Date): Promise<boolean> {
        return this.factory.emTransacao(async (tx) => {
            if (!(await tx.criarTarefaRepository().travarNaLixeiraAntesDe(codigo, limite))) return false;
            await new GerirAnexos(tx).excluirDosDonos(DonoAnexo.TAREFA, [codigo]);
            await tx.criarTarefaRepository().excluir(codigo);
            return true;
        });
    }

    /**
     * Apaga de vez o que está na lixeira há mais de 7 dias, uma tarefa por transação: anexos (arquivos só depois do
     * COMMIT, pela exclusão adiada da fábrica da transação), comentários e checklist em cascata; o histórico fica.
     * Falha numa tarefa vai para o log e não para as outras.
     */
    async purgar(agora: Date, log: (msg: string) => void = console.error): Promise<{ apagadas: number; falhas: number }> {
        const limite = new Date(agora.getTime() - DIAS_NA_LIXEIRA * DIA);
        const codigos = await this.factory.criarTarefaRepository().listarCodigosNaLixeiraAntesDe(limite);
        let apagadas = 0;
        let falhas = 0;
        for (const codigo of codigos) {
            try {
                // Restaurada depois da lista: confere de novo, travando a linha, antes de apagar qualquer coisa.
                if (await this.apagarDeVez(codigo, limite)) apagadas++;
            } catch (erro: any) {
                falhas++;
                log(`Lixeira: tarefa ${codigo} não foi apagada: ${erro?.message ?? erro}`);
            }
        }
        return { apagadas, falhas };
    }
}
