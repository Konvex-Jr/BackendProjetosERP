import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Projeto from "../../domain/entity/Projeto";
import Tarefa from "../../domain/entity/Tarefa";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import StatusProjeto from "../../domain/enum/StatusProjeto";
import {
    ContagemPessoa,
    TarefaParaContagem,
    contarOcupacao,
    noDia,
    segundaDaSemana,
    tarefasDaContagem,
} from "../../domain/service/ocupacao";
import { hoje as hojeEmSaoPaulo } from "../../shared/datas";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { acessoAoProjeto } from "../../shared/seguranca/visibilidadeProjetos";

const DIA = 86_400_000;
/** Concluída não entra em nenhuma contagem (tarefasDaContagem): não precisa ser lida. */
const SEM_CONCLUIDAS = { semConcluidas: true };

/** Período `[de, ate]` em dias (meia-noite UTC do dia de São Paulo). Sem período: a semana de hoje, segunda a domingo. */
export interface Periodo {
    de: Date;
    ate: Date;
}

export type OcupacaoResumo = ContagemPessoa & { nome: string };

export type ItemOcupacao =
    | {
          tipo: "tarefa";
          codigo: string;
          titulo: string;
          dataFim: string;
          status: string;
          atrasada: boolean;
          projeto: { codigo: string; nome: string };
      }
    | { tipo: "projeto"; projeto: { codigo: string; nome: string }; quantidade: number }
    | { tipo: "outras"; quantidade: number };

export interface OcupacaoDetalhe {
    codigoUsuario: string;
    de: string;
    ate: string;
    contagem: ContagemPessoa;
    itens: ItemOcupacao[];
}

const diaIso = (d: Date) => noDia(d).toISOString().slice(0, 10);

function projetoAtivo(projeto: Projeto): boolean {
    return projeto.status !== StatusProjeto.CONCLUIDO && projeto.status !== StatusProjeto.ARQUIVADO;
}

/**
 * Ocupação por contagem (sessão 32b, spec seção 7): abertas, que vencem, atrasadas, em análise e projetos de cada
 * pessoa num período. As contagens de todos são públicas para quem está logado; o detalhe respeita `acessoAoProjeto`
 * (completo = linha por tarefa; cartão = linha por projeto com a quantidade, sem título; projeto sumido = "outras").
 */
export default class ConsultarOcupacao {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly hoje: () => Date = hojeEmSaoPaulo,
    ) {}

    /** Pessoas na EJ (ativo e trainee) com as contagens do período. */
    async todas(periodo?: Periodo): Promise<OcupacaoResumo[]> {
        const dia = this.hoje();
        const { de, ate } = periodo ?? this.semanaDe(dia);
        const pessoas = await this.factory.criarUsuarioRepository().listar({ status: STATUS_NA_EJ });
        const { tarefas, projetos } = await this.carregar(await this.factory.criarTarefaRepository().listar(SEM_CONCLUIDAS));
        const contagens = contarOcupacao(
            tarefas,
            this.projetosPorPessoa(projetos),
            pessoas.map((p) => p.codigo),
            de,
            ate,
            dia,
        );
        return contagens.map((c, i) => ({ ...c, nome: pessoas[i].nome }));
    }

    /** Contagem de uma pessoa (perfil). */
    async contagemDe(codigoUsuario: string, periodo?: Periodo): Promise<ContagemPessoa> {
        const dia = this.hoje();
        const { de, ate } = periodo ?? this.semanaDe(dia);
        const { tarefas, projetos } = await this.carregar(
            await this.factory.criarTarefaRepository().listarPorResponsavel(codigoUsuario, SEM_CONCLUIDAS),
        );
        return contarOcupacao(tarefas, this.projetosPorPessoa(projetos), [codigoUsuario], de, ate, dia)[0];
    }

    /** Detalhe de uma pessoa: só mostra de cada tarefa o que quem pede pode ver do projeto dela. */
    async dePessoa(usuario: UsuarioAutenticado, codigoUsuario: string, periodo?: Periodo): Promise<OcupacaoDetalhe> {
        const pessoa = await this.factory.criarUsuarioRepository().buscarPorCodigo(codigoUsuario);
        if (!pessoa) throw new ErroNaoEncontrado("Pessoa não encontrada.");
        const dia = this.hoje();
        const { de, ate } = periodo ?? this.semanaDe(dia);
        const lidas = await this.factory.criarTarefaRepository().listarPorResponsavel(codigoUsuario, SEM_CONCLUIDAS);
        const { tarefas, projetos } = await this.carregar(lidas);
        const [contagem] = contarOcupacao(tarefas, this.projetosPorPessoa(projetos), [codigoUsuario], de, ate, dia);

        const porCodigo = new Map(lidas.map((t) => [t.codigo, t]));
        const itens: ItemOcupacao[] = [];
        const porProjeto = new Map<string, { tipo: "projeto"; projeto: { codigo: string; nome: string }; quantidade: number }>();
        let outras = 0;
        for (const t of tarefas) {
            const g = tarefasDaContagem(t, codigoUsuario, de, ate, dia);
            if (!g.aberta && !g.atrasada) continue;
            const tarefa = porCodigo.get(t.codigo)!;
            const projeto = projetos.get(tarefa.projeto.codigo);
            const acesso = projeto ? acessoAoProjeto(usuario, projeto) : null;
            if (acesso === "completo") {
                itens.push({
                    tipo: "tarefa",
                    codigo: tarefa.codigo,
                    titulo: tarefa.titulo,
                    dataFim: diaIso(tarefa.dataFim),
                    status: tarefa.status,
                    atrasada: g.atrasada,
                    projeto: { codigo: projeto!.codigo, nome: projeto!.nome },
                });
            } else if (acesso === "cartao") {
                const linha = porProjeto.get(projeto!.codigo) ?? {
                    tipo: "projeto" as const,
                    projeto: { codigo: projeto!.codigo, nome: projeto!.nome },
                    quantidade: 0,
                };
                linha.quantidade++;
                porProjeto.set(projeto!.codigo, linha);
            } else {
                outras++;
            }
        }
        itens.push(...porProjeto.values());
        if (outras > 0) itens.push({ tipo: "outras", quantidade: outras });

        return { codigoUsuario, de: diaIso(de), ate: diaIso(ate), contagem, itens };
    }

    /** Todas as tarefas já na forma da contagem (sessão 32c: carga da equipe no sininho). */
    async tarefasParaContagem(): Promise<TarefaParaContagem[]> {
        return (await this.carregar(await this.factory.criarTarefaRepository().listar(SEM_CONCLUIDAS))).tarefas;
    }

    private semanaDe(dia: Date): Periodo {
        const de = segundaDaSemana(dia);
        return { de, ate: new Date(de.getTime() + 6 * DIA) };
    }

    /** Projetos ativos, não gerais, em cuja equipe atual cada pessoa está. */
    private projetosPorPessoa(projetos: Map<string, Projeto>): Map<string, number> {
        const contagem = new Map<string, number>();
        for (const p of projetos.values()) {
            if (p.geralDaArea || !projetoAtivo(p)) continue;
            for (const m of p.membros) contagem.set(m.codigo, (contagem.get(m.codigo) ?? 0) + 1);
        }
        return contagem;
    }

    /** Converte as tarefas para a conta, com o projeto atual (status de hoje). */
    private async carregar(lidas: Tarefa[]): Promise<{ tarefas: TarefaParaContagem[]; projetos: Map<string, Projeto> }> {
        const projetos = new Map((await this.factory.criarProjetoRepository().listar()).map((p) => [p.codigo, p]));
        const tarefas = lidas.map((t) => ({
            codigo: t.codigo,
            dataInicio: t.dataInicio,
            dataFim: t.dataFim,
            status: t.status,
            projetoAtivo: projetoAtivo(projetos.get(t.projeto.codigo) ?? t.projeto),
            responsaveis: t.responsaveis.map((r) => r.codigo),
        }));
        return { tarefas, projetos };
    }
}
