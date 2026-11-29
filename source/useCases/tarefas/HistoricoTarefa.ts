import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import { EventoTarefa, NovoEvento } from "../../domain/entity/EventoTarefa";
import { eventosDaMudanca } from "../../domain/service/historicoTarefa";
import { EfeitoNoQuadro } from "./destinoNoQuadro";

const daTarefa = (t: Tarefa) => ({ codigo: t.codigo, codigoProjeto: t.projeto.codigo, titulo: t.titulo });

/** Grava os eventos de uma gravação da tarefa (sessão 32b). Chamar com a fábrica da transação da mudança. */
export async function registrarMudanca(
    tx: RepositoryFactoryInterface,
    antes: Tarefa | null,
    depois: Tarefa,
    codigoAutor: string | null,
    efeito: EfeitoNoQuadro = null,
): Promise<void> {
    await tx.criarTarefaEventoRepository().registrar(daTarefa(depois), codigoAutor, eventosDaMudanca(antes, depois, efeito));
}

/** Grava um evento avulso (comentário, lixeira). */
export async function registrarEvento(tx: RepositoryFactoryInterface, tarefa: Tarefa, codigoAutor: string | null, evento: NovoEvento) {
    await tx.criarTarefaEventoRepository().registrar(daTarefa(tarefa), codigoAutor, [evento]);
}

type Nome = { codigo: string; nome: string };
export type EventoLido = Omit<EventoTarefa, "codigoAutor"> & { autor: Nome | null };

const CHAVES_COLUNA = ["coluna", "colunaDe", "colunaPara"];
const CHAVES_PESSOAS = ["responsaveis", "incluidos", "retirados"];

/**
 * Eventos da tarefa com os nomes resolvidos (autor, colunas do projeto de hoje e pessoas). Código que já não existe
 * fica com o nome nulo. Quem chama já conferiu que a pessoa vê a tarefa.
 */
export async function lerHistorico(factory: RepositoryFactoryInterface, tarefa: Tarefa): Promise<EventoLido[]> {
    const eventos = await factory.criarTarefaEventoRepository().listarPorTarefa(tarefa.codigo);
    const projeto = await factory.criarProjetoRepository().buscarPorCodigo(tarefa.projeto.codigo);
    const colunas = new Map((projeto?.colunas ?? tarefa.projeto.colunas).map((c) => [c.codigo, c.nome]));
    const pessoas = new Map((await factory.criarUsuarioRepository().listar()).map((u) => [u.codigo, u.nome]));
    const pessoa = (codigo: unknown): Nome | null =>
        typeof codigo === "string" ? { codigo, nome: pessoas.get(codigo) ?? (null as unknown as string) } : null;
    return eventos.map(({ codigoAutor, ...e }) => {
        const dados: Record<string, unknown> = { ...e.dados };
        for (const chave of CHAVES_COLUNA) {
            if (typeof dados[chave] === "string")
                dados[chave] = { codigo: dados[chave], nome: colunas.get(dados[chave] as string) ?? null };
        }
        for (const chave of CHAVES_PESSOAS) {
            if (Array.isArray(dados[chave])) dados[chave] = (dados[chave] as unknown[]).map(pessoa);
        }
        if (e.tipo === "checklist" && dados.acao === "responsavel") {
            dados.antes = pessoa(dados.antes);
            dados.depois = pessoa(dados.depois);
        }
        return { ...e, dados, autor: pessoa(codigoAutor) };
    });
}
