import { mesmasFases } from "../database/FaseProjetoRepositoryDatabase";
import FaseProjeto from "../../../domain/entity/FaseProjeto";
import FaseProjetoRepositoryInterface from "../../../domain/interfaces/FaseProjetoRepositoryInterface";
import ProjetoRepositoryInterface from "../../../domain/interfaces/ProjetoRepositoryInterface";
import TarefaRepositoryInterface from "../../../domain/interfaces/TarefaRepositoryInterface";
import { ErroConflito } from "../../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

/** Fases em memória, por projeto. Como no banco, substituir solta as tarefas das fases que saíram. */
export default class FaseProjetoRepositoryMemory implements FaseProjetoRepositoryInterface {
    private readonly fases = new Map<string, FaseProjeto[]>();

    constructor(
        private readonly tarefas: TarefaRepositoryInterface,
        private readonly projetos: ProjetoRepositoryInterface,
    ) {}

    async listarDoProjeto(codigoProjeto: string): Promise<FaseProjeto[]> {
        return [...(this.fases.get(codigoProjeto) ?? [])];
    }

    async substituir(codigoProjeto: string, fases: FaseProjeto[], esperadas?: string[]): Promise<void> {
        if (!(await this.projetos.buscarPorCodigo(codigoProjeto))) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
        for (const [projeto, lista] of this.fases) {
            if (projeto !== codigoProjeto && lista.some((f) => fases.some((n) => n.codigo === f.codigo))) {
                throw new ErroConflito(MENSAGENS_DE_ERRO.FASE.CRONOGRAMA_MUDOU, "CRONOGRAMA_MUDOU");
            }
        }
        if (
            esperadas &&
            !mesmasFases(
                (this.fases.get(codigoProjeto) ?? []).map((f) => f.codigo),
                esperadas,
            )
        ) {
            throw new ErroConflito(MENSAGENS_DE_ERRO.FASE.CRONOGRAMA_MUDOU, "CRONOGRAMA_MUDOU");
        }
        const ficam = new Set(fases.map((f) => f.codigo));
        for (const t of await this.tarefas.listarPorProjeto(codigoProjeto, { comLixeira: true })) {
            if (t.codigoFase && !ficam.has(t.codigoFase)) await this.tarefas.editar(t.comCronograma({ ...t.cronograma, codigoFase: null }));
        }
        this.fases.set(
            codigoProjeto,
            fases.map((f, ordem) => new FaseProjeto(f.nome, f.entrega, f.cor, ordem, f.codigo)),
        );
    }
}
