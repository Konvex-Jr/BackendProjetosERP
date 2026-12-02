import RequisitoProjeto, { TipoRequisito, ordemRequisitos } from "../../../domain/entity/RequisitoProjeto";
import RequisitoRepositoryInterface, { TarefasDoRequisito } from "../../../domain/interfaces/RequisitoRepositoryInterface";
import ProjetoRepositoryInterface from "../../../domain/interfaces/ProjetoRepositoryInterface";
import TarefaRepositoryInterface from "../../../domain/interfaces/TarefaRepositoryInterface";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

/** Requisitos em memória. A contagem de tarefas lê as tarefas do projeto, inclusive as da lixeira. */
export default class RequisitoRepositoryMemory implements RequisitoRepositoryInterface {
    private readonly requisitos = new Map<string, RequisitoProjeto>();

    constructor(
        private readonly tarefas: TarefaRepositoryInterface,
        private readonly projetos: ProjetoRepositoryInterface,
    ) {}

    async listarDoProjeto(codigoProjeto: string): Promise<RequisitoProjeto[]> {
        return [...this.requisitos.values()].filter((r) => r.codigoProjeto === codigoProjeto).sort(ordemRequisitos);
    }

    async buscarPorCodigo(codigo: string): Promise<RequisitoProjeto | null> {
        return this.requisitos.get(codigo) ?? null;
    }

    async criarVarios(codigoProjeto: string, tipo: TipoRequisito, textos: string[]): Promise<RequisitoProjeto[]> {
        if (!(await this.projetos.buscarPorCodigo(codigoProjeto))) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
        const doTipo = (await this.listarDoProjeto(codigoProjeto)).filter((r) => r.tipo === tipo);
        const maior = doTipo.reduce((m, r) => Math.max(m, r.numero), 0);
        // Valida todos antes de gravar algum (como a transação no banco).
        const novos = textos.map((texto, i) => new RequisitoProjeto(codigoProjeto, tipo, maior + i + 1, texto));
        for (const r of novos) this.requisitos.set(r.codigo, r);
        return novos;
    }

    async editarTexto(codigo: string, texto: string): Promise<RequisitoProjeto> {
        const atual = this.requisitos.get(codigo);
        if (!atual) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.REQUISITO.NAO_ENCONTRADO);
        const editado = atual.comTexto(texto);
        this.requisitos.set(codigo, editado);
        return editado;
    }

    async contarTarefas(codigo: string): Promise<TarefasDoRequisito> {
        const r = this.requisitos.get(codigo);
        if (!r) return { total: 0, naLixeira: 0 };
        const ligadas = (lista: { requisitos: string[] }[]) => lista.filter((t) => t.requisitos.includes(codigo)).length;
        const total = ligadas(await this.tarefas.listarPorProjeto(r.codigoProjeto, { comLixeira: true }));
        const foraDaLixeira = ligadas(await this.tarefas.listarPorProjeto(r.codigoProjeto));
        return { total, naLixeira: total - foraDaLixeira };
    }

    async excluir(codigo: string): Promise<void> {
        this.requisitos.delete(codigo);
    }
}
