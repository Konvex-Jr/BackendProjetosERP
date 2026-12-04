import { ehPresidente } from "../../shared/seguranca/hierarquia";
import PedidoPeriodo from "../../domain/entity/PedidoPeriodo";
import Tarefa from "../../domain/entity/Tarefa";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import { TipoAviso } from "../../domain/interfaces/AvisoRepositoryInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import {
    CapacitacaoDoAviso,
    ItemAcao,
    MAXIMO_ACAO,
    PedidoDoAviso,
    PedidoParaAprovar,
    PeriodoParaAprovar,
    PessoaDoAviso,
    TarefaDoAviso,
    cargaDaSemana,
    equipeSobrecarregada,
    montarAcao,
    tarefaDoAviso,
} from "../../domain/service/situacaoAvisos";
import { hoje as hojeEmSaoPaulo } from "../../shared/datas";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { AlvoDaHierarquia, podeDecidirPedido } from "../../shared/seguranca/hierarquia";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { regrasTarefa } from "../../shared/seguranca/regrasTarefa";
import { acessoAoProjeto, temVisoesDaGestao } from "../../shared/seguranca/visibilidadeProjetos";
import ConsultarOcupacao from "../tarefas/ConsultarOcupacao";
import { contextosDasTarefas } from "../tarefas/contextoTarefa";
import { alvoNaHierarquia } from "../pessoas/posicaoNaHierarquia";

const DIA = 86_400_000;
const MAXIMO_NOVIDADES = 30;
const DIAS_DE_LIDO = 30;

export type AvisoGravado = {
    codigo: string;
    tipo: TipoAviso;
    criadoEm: string;
    lido: boolean;
    autor: PessoaDoAviso | null;
} & (
    | { tarefa: TarefaDoAviso }
    | { capacitacao: CapacitacaoDoAviso }
    /** Sessão 34a: `periodo_aprovado` e `periodo_recusado`; `motivo` (da recusa) só no recusado. */
    | { pedido: PedidoDoAviso; motivo?: string }
    /** Sessão 36: `certificados_para_assinar` (presidente) e `certificado_disponivel` (pessoa). */
    | { lote: { codigo: string; projeto: string } }
);

const dia = (d: Date) => d.toISOString().slice(0, 10);

function pedidoDoAviso(p: PedidoPeriodo): PedidoDoAviso {
    return {
        codigo: p.codigo,
        area: { codigo: p.area.codigo, nome: p.area.nome },
        cargo: p.cargo ? { codigo: p.cargo.codigo, nome: p.cargo.nome } : null,
        inicio: dia(p.inicio),
        fim: dia(p.fim),
    };
}

export interface RespostaAvisos {
    /** Itens de ação (todos, antes do corte de 30) + novidades não lidas (das mostradas). */
    numero: number;
    acao: ItemAcao[];
    novidades: AvisoGravado[];
    /** Só com `gestao.visoes`; vazio para os demais. */
    equipe: (PessoaDoAviso & { carga: number })[];
    /** Só com `gestao.visoes`; `null` para os demais. */
    limiteSobrecarga: number | null;
}

/** Sininho (sessão 32c, spec 5.1): ação ("Precisa de você"), novidades (avisos gravados) e equipe sobrecarregada. */
export default class ConsultarAvisos {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly agora: () => Date = () => new Date(),
        private readonly hoje: () => Date = hojeEmSaoPaulo,
    ) {}

    async listar(usuario: UsuarioAutenticado): Promise<RespostaAvisos> {
        const f = this.factory;
        const repo = f.criarAvisoRepository();
        await repo.apagarLidosAntes(usuario.codigo, new Date(this.agora().getTime() - DIAS_DE_LIDO * DIA));
        const [registros, minhas, projetos, capacitacoes] = await Promise.all([
            repo.listarDoUsuario(usuario.codigo),
            f.criarTarefaRepository().listarPorResponsavel(usuario.codigo),
            f.criarProjetoRepository().listar(),
            f.criarCapacitacaoRepository().listar(),
        ]);
        const porProjeto = new Map(projetos.map((p) => [p.codigo, p]));
        const completo = (t: Tarefa) => {
            const projeto = porProjeto.get(t.projeto.codigo);
            return !!projeto && acessoAoProjeto(usuario, projeto) === "completo";
        };
        // Só tarefas de projetos com acesso completo, antes de contar e cortar: vale para tudo o que segue.
        const visiveis = minhas.filter(completo);
        const tarefas = new Map(visiveis.map((t) => [t.codigo, t]));
        // Avisos da aprovação falam de tarefas em que a pessoa não é responsável (quem aprova).
        const faltam = [...new Set(registros.map((r) => r.codigoTarefa).filter((c): c is string => !!c && !tarefas.has(c)))];
        for (const codigo of faltam) {
            const t = await f.criarTarefaRepository().buscarPorCodigo(codigo);
            if (t && completo(t)) tarefas.set(t.codigo, t);
        }

        const usuarios = f.criarUsuarioRepository();
        const pessoas = new Map<string, PessoaDoAviso | null>();
        const pessoaDe = async (codigo: string | null) => {
            if (!codigo) return null;
            if (!pessoas.has(codigo)) {
                const u = await usuarios.buscarPorCodigo(codigo);
                pessoas.set(codigo, u ? { codigo: u.codigo, nome: u.nomeExibicao || u.nome, foto: u.foto } : null);
            }
            return pessoas.get(codigo)!;
        };

        // "Para aprovar": aviso gravado (lido ou não) enquanto a tarefa segue em análise e a regra `aprovar` vale agora.
        // Um item por tarefa, com o pedido mais recente (o que está valendo).
        const pedidos = new Map<string, { codigoAutor: string | null; criadoEm: Date }>();
        for (const r of registros) {
            if (r.tipo !== "tarefa_para_aprovar" || !r.codigoTarefa) continue;
            const atual = pedidos.get(r.codigoTarefa);
            if (!atual || r.criadoEm > atual.criadoEm) pedidos.set(r.codigoTarefa, { codigoAutor: r.codigoAutor, criadoEm: r.criadoEm });
        }
        const emAnalise = [...pedidos.keys()]
            .map((c) => tarefas.get(c))
            .filter((t): t is Tarefa => !!t && t.status === StatusTarefa.ANALISE);
        const paraAprovar: PedidoParaAprovar[] = [];
        if (emAnalise.length) {
            const contexto = await contextosDasTarefas(f, emAnalise);
            for (const t of emAnalise) {
                const projeto = porProjeto.get(t.projeto.codigo)!;
                if (!regrasTarefa(usuario, t, projeto, contexto(t, projeto)).aprovar) continue;
                const pedido = pedidos.get(t.codigo)!;
                paraAprovar.push({ tarefa: t, pedidoPor: await pessoaDe(pedido.codigoAutor), pedidoEm: pedido.criadoEm });
            }
        }

        // Pedidos de período (sessão 34a). Pedido que sumiu (cancelado) ou já decidido = aviso ignorado; o item só
        // aparece enquanto a pessoa pode decidir agora (mudou de cargo, perdeu `pessoas.gerir`: some).
        const pedidosLidos = new Map<string, PedidoPeriodo | null>();
        const pedidoDe = async (codigo: string | null) => {
            if (!codigo) return null;
            if (!pedidosLidos.has(codigo)) pedidosLidos.set(codigo, await f.criarPedidoPeriodoRepository().buscarPorCodigo(codigo));
            return pedidosLidos.get(codigo)!;
        };
        const alvos = new Map<string, AlvoDaHierarquia>();
        const periodosParaAprovar: PeriodoParaAprovar[] = [];
        const jaVistos = new Set<string>();
        for (const r of registros) {
            if (r.tipo !== "periodo_para_aprovar" || !r.codigoPedido || jaVistos.has(r.codigoPedido)) continue;
            jaVistos.add(r.codigoPedido);
            const pedido = await pedidoDe(r.codigoPedido);
            if (!pedido || !pedido.pendente) continue;
            if (!alvos.has(pedido.codigoUsuario))
                alvos.set(pedido.codigoUsuario, await alvoNaHierarquia(f, { codigo: pedido.codigoUsuario }));
            if (!podeDecidirPedido(usuario, alvos.get(pedido.codigoUsuario)!, pedido.cargo)) continue;
            const pessoa = await pessoaDe(pedido.codigoUsuario);
            if (!pessoa) continue;
            periodosParaAprovar.push({
                motivo: "periodo_para_aprovar",
                pessoa,
                pedido: pedidoDoAviso(pedido),
                pedidoEm: r.criadoEm.toISOString(),
            });
        }

        const todaAcao = montarAcao({
            codigoUsuario: usuario.codigo,
            hoje: this.hoje(),
            tarefas: visiveis,
            paraAprovar,
            periodosParaAprovar,
            capacitacoes,
        });

        const porCapacitacao = new Map(capacitacoes.map((c) => [c.codigo, c]));
        const novidades: AvisoGravado[] = [];
        for (const r of registros) {
            if (novidades.length >= MAXIMO_NOVIDADES) break;
            let alvo:
                | { tarefa: TarefaDoAviso }
                | { capacitacao: CapacitacaoDoAviso }
                | { pedido: PedidoDoAviso; motivo?: string }
                | { lote: { codigo: string; projeto: string } };
            if (r.tipo === "certificados_para_assinar" || r.tipo === "certificado_disponivel") {
                // O aviso só vale enquanto o lote está na situação dele (assinado pelo presidente some da lista dele).
                const lote = r.codigoLote ? await f.criarLoteCertificadoRepository().buscar(r.codigoLote) : null;
                const esperado = r.tipo === "certificados_para_assinar" ? "aguardando_presidente" : "assinado";
                if (!lote || lote.situacao !== esperado) continue;
                if (r.tipo === "certificados_para_assinar" && !ehPresidente(usuario)) continue;
                alvo = { lote: { codigo: lote.codigo, projeto: lote.projetoNome } };
            } else if (r.tipo === "periodo_para_aprovar") {
                // É item de "Precisa de você", não novidade.
                continue;
            } else if (r.tipo === "periodo_aprovado" || r.tipo === "periodo_recusado") {
                const pedido = await pedidoDe(r.codigoPedido);
                if (!pedido || pedido.codigoUsuario !== usuario.codigo) continue;
                alvo = { pedido: pedidoDoAviso(pedido), ...(r.tipo === "periodo_recusado" ? { motivo: pedido.motivoRecusa ?? "" } : {}) };
            } else if (r.tipo !== "capacitacao_nova") {
                const t = r.codigoTarefa ? tarefas.get(r.codigoTarefa) : undefined;
                if (!t) continue;
                alvo = { tarefa: tarefaDoAviso(t) };
            } else {
                const c = r.codigoCapacitacao ? porCapacitacao.get(r.codigoCapacitacao) : undefined;
                if (!c) continue;
                alvo = { capacitacao: { codigo: c.codigo, titulo: c.titulo, data: c.data.toISOString().slice(0, 10), hora: c.hora } };
            }
            novidades.push({
                codigo: r.codigo,
                tipo: r.tipo,
                criadoEm: r.criadoEm.toISOString(),
                lido: !!r.lidoEm,
                autor: await pessoaDe(r.codigoAutor),
                ...alvo,
            });
        }

        let equipe: RespostaAvisos["equipe"] = [];
        let limiteSobrecarga: number | null = null;
        if (temVisoesDaGestao(usuario)) {
            limiteSobrecarga = (await f.criarConfigAvisosRepository().obter()).limiteSobrecarga;
            const naEj = (await usuarios.listar({ status: STATUS_NA_EJ })).filter((u) => u.ativo && !u.convitePendente);
            const contagem = await new ConsultarOcupacao(f, this.hoje).tarefasParaContagem();
            const carga = cargaDaSemana(
                contagem,
                naEj.map((u) => u.codigo),
                this.hoje(),
            );
            equipe = equipeSobrecarregada(
                naEj.map((u) => ({ codigo: u.codigo, nome: u.nomeExibicao || u.nome, foto: u.foto })),
                carga,
                limiteSobrecarga,
            );
        }

        const naoLidas = novidades.filter((n) => !n.lido).length;
        return { numero: todaAcao.length + naoLidas, acao: todaAcao.slice(0, MAXIMO_ACAO), novidades, equipe, limiteSobrecarga };
    }

    /** Sem `codigos`: marca todos. Com `codigos`: precisa ser lista de textos; códigos que não são da pessoa são ignorados. */
    async marcarLidos(usuario: UsuarioAutenticado, codigos?: unknown): Promise<{ numero: number }> {
        if (codigos !== undefined && (!Array.isArray(codigos) || codigos.some((c) => typeof c !== "string"))) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.AVISOS.CODIGOS_INVALIDOS, "AVISOS_CODIGOS_INVALIDOS");
        }
        await this.factory.criarAvisoRepository().marcarLidos(usuario.codigo, codigos as string[] | undefined);
        return { numero: (await this.listar(usuario)).numero };
    }
}
