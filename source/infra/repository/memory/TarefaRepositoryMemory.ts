import StatusTarefa from "../../../domain/enum/StatusTarefa";
import ItemChecklistTarefa from "../../../domain/entity/ItemChecklistTarefa";
import Tarefa from "../../../domain/entity/Tarefa";
import { fimDaSemana } from "../../../shared/datas";
import { noDia } from "../../../domain/service/ocupacao";
import TarefaRepositoryInterface, { ContagemTarefas, TarefaNaLixeira } from "../../../domain/interfaces/TarefaRepositoryInterface";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { reposicionar } from "../database/TarefaRepositoryDatabase";

export default class TarefaRepositoryMemory implements TarefaRepositoryInterface {
    private tarefas: Tarefa[];
    /** Posição na coluna (sessão 32a), como a coluna `posicao` do banco. */
    private readonly posicoes = new Map<string, number>();
    /** Lixeira (sessão 32b), como `excluida_em`/`excluida_por` do banco. */
    private readonly lixeira = new Map<string, { em: Date; por: string | null }>();

    /** `aoExcluir`: avisado de cada tarefa apagada de vez (o histórico imita o `ON DELETE SET NULL` do banco). */
    constructor(private readonly aoExcluir: (codigo: string) => void = () => undefined) {
        this.tarefas = [];
    }

    /** Tarefas fora da lixeira: tudo o que as leituras veem (predecessora na lixeira é ignorada, como no banco). */
    private get ativas(): Tarefa[] {
        return this.tarefas.filter((t) => !this.lixeira.has(t.codigo)).map((t) => this.semDependenciaNaLixeira(t));
    }

    private semDependenciaNaLixeira(t: Tarefa): Tarefa {
        return t.dependeDe.some((c) => this.lixeira.has(c)) ? t.comDependencias(t.dependeDe.filter((c) => !this.lixeira.has(c))) : t;
    }

    private fimDa(codigoColuna: string | undefined): number {
        const nela = this.tarefas.filter((t) => t.coluna?.codigo === codigoColuna).map((t) => this.posicoes.get(t.codigo) ?? 0);
        return nela.length ? Math.max(...nela) + 1 : 0;
    }

    private ordenadas(lista: Tarefa[]): Tarefa[] {
        // Ordem estável pela posição, como o ORDER BY posicao do banco.
        return lista
            .map((t, i) => ({ t, i }))
            .sort((a, b) => (this.posicoes.get(a.t.codigo) ?? 0) - (this.posicoes.get(b.t.codigo) ?? 0) || a.i - b.i)
            .map((x) => x.t);
    }

    async criar(tarefa: Tarefa): Promise<Tarefa> {
        this.posicoes.set(tarefa.codigo, this.fimDa(tarefa.coluna?.codigo));
        this.tarefas.push(tarefa);
        return tarefa;
    }

    async listar(opcoes: { semConcluidas?: boolean } = {}): Promise<Tarefa[]> {
        return this.ordenadas(this.ativas.filter((t) => !(opcoes.semConcluidas && t.status === StatusTarefa.CONCLUIDA)));
    }

    async listarPorProjeto(codigoProjeto: string, opcoes: { comLixeira?: boolean } = {}): Promise<Tarefa[]> {
        const base = opcoes.comLixeira ? this.tarefas : this.ativas;
        return this.ordenadas(base.filter((t) => t.projeto?.codigo === codigoProjeto));
    }

    async listarCodigosPorProjeto(codigoProjeto: string, opcoes: { ativas?: boolean } = {}): Promise<string[]> {
        return this.tarefas
            .filter((t) => t.projeto?.codigo === codigoProjeto && !(opcoes.ativas && this.lixeira.has(t.codigo)))
            .map((t) => t.codigo);
    }

    async contarPorProjetos(codigosProjetos: string[], hoje: Date): Promise<Map<string, ContagemTarefas>> {
        const mapa = new Map<string, ContagemTarefas>(
            codigosProjetos.map((c) => [c, { total: 0, concluidas: 0, atrasadas: 0, semana: 0 }]),
        );
        const domingo = fimDaSemana(hoje);
        for (const t of this.ativas) {
            const contagem = t.projeto ? mapa.get(t.projeto.codigo) : undefined;
            if (!contagem) continue;
            contagem.total++;
            if (t.status === StatusTarefa.CONCLUIDA) {
                contagem.concluidas++;
                continue;
            }
            // Em análise (32a): conta no total (aberta no progresso), mas não como atrasada nem da semana.
            if (t.status === StatusTarefa.ANALISE) continue;
            if (t.dataFim < hoje) contagem.atrasadas++;
            else if (t.dataFim <= domingo) contagem.semana++;
        }
        return mapa;
    }

    async listarComPrazoEm(dias: Date[]): Promise<Tarefa[]> {
        // Por dia, como o `data_fim = ANY($1::date[])` do banco: um prazo com hora (meio-dia vindo da tela) também conta.
        const alvo = new Set(dias.map((d) => noDia(d).getTime()));
        return this.ordenadas(
            this.ativas.filter(
                (t) => alvo.has(noDia(t.dataFim).getTime()) && t.status !== StatusTarefa.CONCLUIDA && t.status !== StatusTarefa.ANALISE,
            ),
        );
    }

    async listarPorResponsavel(codigoUsuario: string, opcoes: { semConcluidas?: boolean } = {}): Promise<Tarefa[]> {
        return this.ordenadas(
            this.ativas.filter(
                (t) =>
                    t.responsaveis.some((r) => r.codigo === codigoUsuario) &&
                    !(opcoes.semConcluidas && t.status === StatusTarefa.CONCLUIDA),
            ),
        );
    }

    async buscarPorCodigo(codigo: string): Promise<Tarefa | null> {
        return this.ativas.find((t) => t.codigo === codigo) ?? null;
    }

    async editar(tarefa: Tarefa): Promise<Tarefa> {
        const indice = this.tarefas.findIndex((t) => t.codigo === tarefa.codigo);

        if (indice === -1) {
            throw new ErroNaoEncontrado("Tarefa não encontrada.");
        }

        const anterior = this.tarefas[indice];
        if (anterior.coluna?.codigo !== tarefa.coluna?.codigo) this.posicoes.set(tarefa.codigo, this.fimDa(tarefa.coluna?.codigo));
        // Predecessora na lixeira não chega na tarefa lida: o vínculo fica para quando ela voltar (como no banco).
        const manter = anterior.dependeDe.filter((c) => this.lixeira.has(c) && !tarefa.dependeDe.includes(c));
        this.tarefas[indice] = manter.length ? tarefa.comDependencias([...manter, ...tarefa.dependeDe]) : tarefa;
        return tarefa;
    }

    async reservarColuna(): Promise<void> {}

    async posicionar(codigo: string, antesDe: string | null): Promise<void> {
        const tarefa = this.tarefas.find((t) => t.codigo === codigo);
        if (!tarefa) throw new ErroNaoEncontrado("Tarefa não encontrada.");
        const ordem = this.ordenadas(this.ativas.filter((t) => t.coluna?.codigo === tarefa.coluna?.codigo)).map((t) => t.codigo);
        reposicionar(ordem, codigo, antesDe).forEach((c, i) => this.posicoes.set(c, i));
    }

    async marcarItem(codigoTarefa: string, codigoItem: string, feito: boolean): Promise<boolean> {
        const indice = this.tarefas.findIndex((t) => t.codigo === codigoTarefa);
        if (indice === -1 || this.lixeira.has(codigoTarefa)) return false;
        const tarefa = this.tarefas[indice];
        if (!tarefa.checklist.some((i) => i.codigo === codigoItem)) return false;
        this.tarefas[indice] = tarefa.comChecklist(
            tarefa.checklist.map((i) => (i.codigo === codigoItem ? new ItemChecklistTarefa(i.texto, feito, i.codigo, i.responsavel) : i)),
        );
        return true;
    }

    async excluir(codigo: string): Promise<void> {
        const indice = this.tarefas.findIndex((t) => t.codigo === codigo);

        if (indice === -1) {
            throw new ErroNaoEncontrado("Tarefa não encontrada.");
        }

        this.tarefas.splice(indice, 1);
        this.lixeira.delete(codigo);
        this.aoExcluir(codigo);
        this.tarefas = this.tarefas.map((t) =>
            t.dependeDe.includes(codigo) ? t.comDependencias(t.dependeDe.filter((c) => c !== codigo)) : t,
        );
    }

    async moverParaLixeira(codigo: string, codigoUsuario: string, em: Date): Promise<void> {
        if (!this.ativas.some((t) => t.codigo === codigo)) throw new ErroNaoEncontrado("Tarefa não encontrada.");
        this.lixeira.set(codigo, { em, por: codigoUsuario });
    }

    async restaurar(codigo: string): Promise<void> {
        const tarefa = this.tarefas.find((t) => t.codigo === codigo);
        if (!tarefa || !this.lixeira.has(codigo)) throw new ErroNaoEncontrado("Tarefa não encontrada.");
        this.lixeira.delete(codigo);
        this.posicoes.set(codigo, -1);
        this.posicoes.set(codigo, this.fimDa(tarefa.coluna?.codigo));
    }

    private naLixeira(t: Tarefa): TarefaNaLixeira {
        const l = this.lixeira.get(t.codigo)!;
        return { tarefa: t, excluidaEm: l.em, codigoExcluidaPor: l.por };
    }

    async listarLixeira(codigoProjeto: string): Promise<TarefaNaLixeira[]> {
        return this.tarefas
            .filter((t) => this.lixeira.has(t.codigo) && t.projeto?.codigo === codigoProjeto)
            .map((t) => this.naLixeira(t))
            .sort((a, b) => b.excluidaEm.getTime() - a.excluidaEm.getTime());
    }

    async buscarNaLixeira(codigo: string): Promise<TarefaNaLixeira | null> {
        const t = this.tarefas.find((x) => x.codigo === codigo);
        return t && this.lixeira.has(codigo) ? this.naLixeira(t) : null;
    }

    async listarCodigosNaLixeiraAntesDe(limite: Date): Promise<string[]> {
        return [...this.lixeira.entries()].filter(([, l]) => l.em.getTime() < limite.getTime()).map(([codigo]) => codigo);
    }

    async travarNaLixeiraAntesDe(codigo: string, limite: Date): Promise<boolean> {
        const l = this.lixeira.get(codigo);
        return !!l && l.em.getTime() < limite.getTime();
    }

    async travarStatus(codigo: string): Promise<StatusTarefa | null> {
        return this.ativas.find((t) => t.codigo === codigo)?.status ?? null;
    }

    async excluirPorProjeto(codigoProjeto: string): Promise<void> {
        for (const t of this.tarefas) if (t.projeto?.codigo === codigoProjeto) this.aoExcluir(t.codigo);
        this.tarefas = this.tarefas.filter((t) => t.projeto?.codigo !== codigoProjeto);
    }
}
