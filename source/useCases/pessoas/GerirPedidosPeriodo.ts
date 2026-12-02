import PedidoPeriodo from "../../domain/entity/PedidoPeriodo";
import PeriodoArea, { sobrepoe, validarNovoPeriodo } from "../../domain/entity/PeriodoArea";
import Usuario from "../../domain/entity/Usuario";
import { DecisaoPedido } from "../../domain/interfaces/PedidoPeriodoRepositoryInterface";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { hoje as hojeEmSaoPaulo } from "../../shared/datas";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { AlvoDaHierarquia, exigirDarCargo, exigirGerirPessoa, podeDecidirPedido, podeGerirPessoa } from "../../shared/seguranca/hierarquia";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { avisarDecisaoDoPedido, avisarPedidoDePeriodo } from "../avisos/registrarAvisos";
import GerirPeriodosArea from "./GerirPeriodosArea";
import { alvoNaHierarquia } from "./posicaoNaHierarquia";

const M = MENSAGENS_DE_ERRO.PEDIDO_PERIODO;
const DIA = 86_400_000;
/** Pedidos pendentes que uma pessoa pode ter ao mesmo tempo. */
export const MAXIMO_PENDENTES = 20;
/** O recusado fica na lista, com o motivo, por este tempo. */
const DIAS_DE_RECUSADO = 30;
const MOTIVO_MAXIMO = 500;

export interface PedidoPeriodoEntrada {
    codigoArea: string;
    codigoCargo?: string | null;
    inicio: Date;
    fim: Date | null;
}

/** O pedido como as rotas o devolvem. */
export interface PedidoPeriodoResposta {
    codigo: string;
    codigoUsuario: string;
    area: { codigo: string; nome: string };
    cargo: { codigo: string; nome: string } | null;
    inicio: Date;
    fim: Date;
    situacao: PedidoPeriodo["situacao"];
    motivoRecusa: string | null;
    criadoEm: Date;
    decididoEm: Date | null;
    decididoPorNome: string | null;
    /** Quem pede a resposta pode aprovar ou recusar este pedido agora. */
    podeDecidir: boolean;
}

const formatar = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

/**
 * Sessão 34a: a própria pessoa pede a inclusão de um período passado (área, cargo opcional, início e fim); quem
 * gere o cadastro dela aprova ou recusa. O pedido NÃO é período: fica em `pedidos_periodo` e só vira período na
 * aprovação, pelo mesmo caminho da gestão (`GerirPeriodosArea.criar`, com todas as validações).
 * As permissões ficam aqui (e não na rota) porque dependem do pedido lido: a pessoa dona e o cargo pedido.
 */
export default class GerirPedidosPeriodo {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly hoje: () => Date = hojeEmSaoPaulo,
        private readonly agora: () => Date = () => new Date(),
    ) {}

    /** A própria pessoa e quem gere o cadastro dela: pendentes e recusados dos últimos 30 dias. */
    async listar(codigoUsuario: string, quem: UsuarioAutenticado): Promise<PedidoPeriodoResposta[]> {
        const pessoa = await this.pessoa(codigoUsuario);
        const alvo = await alvoNaHierarquia(this.factory, pessoa);
        if (quem.codigo !== codigoUsuario && !podeGerirPessoa(quem, alvo)) throw new ErroProibido(M.SEM_ACESSO);
        const limite = this.agora().getTime() - DIAS_DE_RECUSADO * DIA;
        const visiveis = (await this.factory.criarPedidoPeriodoRepository().listarDe(codigoUsuario)).filter(
            (p) => p.pendente || (p.situacao === "recusado" && !!p.decididoEm && p.decididoEm.getTime() >= limite),
        );
        return Promise.all(visiveis.map((p) => this.resposta(p, quem, alvo)));
    }

    async pedir(codigoUsuario: string, entrada: PedidoPeriodoEntrada, quem: UsuarioAutenticado): Promise<PedidoPeriodoResposta> {
        if (quem.codigo !== codigoUsuario) throw new ErroProibido(M.SO_A_PROPRIA_PESSOA);
        const pessoa = await this.pessoa(codigoUsuario);
        // Só período já encerrado; o período atual (aberto) segue com a gestão.
        if (!entrada.fim || entrada.fim.getTime() > this.hoje().getTime()) throw new ErroValidacao(M.SO_PASSADO, "PEDIDO_SO_PASSADO");

        const area = await this.factory.criarAreaRepository().buscarPorCodigo(entrada.codigoArea);
        if (!area) throw new ErroNaoEncontrado("Área não encontrada.");
        const cargo = entrada.codigoCargo ? await this.factory.criarCargoRepository().buscarPorCodigo(entrada.codigoCargo) : null;
        if (entrada.codigoCargo && !cargo) throw new ErroNaoEncontrado("Cargo não encontrado.");

        // As mesmas regras do período de verdade, já no pedido: um pedido que a gestão não conseguiria aprovar
        // (área inativa, fim depois da saída, datas trocadas) não chega a existir.
        const ensaio = new PeriodoArea(codigoUsuario, area, cargo, entrada.inicio, entrada.fim, null);
        try {
            validarNovoPeriodo(ensaio, await this.factory.criarPeriodoAreaRepository().listarDe(codigoUsuario), null, pessoa);
        } catch (erro) {
            if (erro instanceof ErroValidacao && erro.codigo === "PERIODO_SOBREPOSTO")
                throw new ErroConflito(erro.message, "PEDIDO_SOBREPOSTO");
            throw erro;
        }

        const pedido = new PedidoPeriodo({
            codigoUsuario,
            area: { codigo: area.codigo, nome: area.nome },
            cargo: cargo ? { codigo: cargo.codigo, nome: cargo.nome, posicao: cargo.posicao } : null,
            inicio: entrada.inicio,
            fim: entrada.fim,
            criadoEm: this.agora(),
        });
        const alvo = await alvoNaHierarquia(this.factory, pessoa);
        await this.factory.emTransacao(async (tx) => {
            // A pessoa fica travada enquanto se conferem os pendentes dela: dois pedidos iguais enviados ao mesmo
            // tempo não passam os dois (o segundo espera, relê e recebe 409), nem furam o limite.
            await tx.criarUsuarioRepository().travar(codigoUsuario);
            const pendentes = (await tx.criarPedidoPeriodoRepository().listarDe(codigoUsuario)).filter((p) => p.pendente);
            const cruzado = pendentes.find((p) => p.area.codigo === area.codigo && sobrepoe(p, ensaio));
            if (cruzado)
                throw new ErroConflito(M.SOBREPOSTO_A_PEDIDO(formatar(cruzado.inicio), formatar(cruzado.fim)), "PEDIDO_SOBREPOSTO");
            if (pendentes.length >= MAXIMO_PENDENTES) throw new ErroValidacao(M.LIMITE(MAXIMO_PENDENTES), "PEDIDO_LIMITE");
            await tx.criarPedidoPeriodoRepository().criar(pedido);
            await avisarPedidoDePeriodo(tx, pedido, alvo);
        });
        return this.resposta(pedido, quem, alvo);
    }

    /** A própria pessoa desiste de um pedido pendente; os avisos dele saem junto. */
    async cancelar(codigoUsuario: string, codigoPedido: string, quem: UsuarioAutenticado): Promise<void> {
        if (quem.codigo !== codigoUsuario) throw new ErroProibido(M.SO_A_PROPRIA_PESSOA);
        await this.factory.emTransacao(async (tx) => {
            const pedidos = tx.criarPedidoPeriodoRepository();
            const pedido = this.exigirPendenteDa(await pedidos.travar(codigoPedido), codigoUsuario);
            await tx.criarAvisoRepository().excluirDoPedido(pedido.codigo);
            await pedidos.excluir(pedido.codigo);
        });
    }

    /**
     * Cria o período de verdade e marca o pedido, tudo numa transação com o pedido travado: de duas decisões ao
     * mesmo tempo, a segunda lê o pedido já decidido e recebe 409. Se o período já não cabe (a gestão lançou outro
     * que cruza, a área foi desativada), 409 com a mensagem da regra, e o pedido segue pendente.
     */
    async aprovar(codigoUsuario: string, codigoPedido: string, gestor: UsuarioAutenticado) {
        const alvo = await this.exigirDecidir(codigoUsuario, codigoPedido, gestor);
        return this.factory.emTransacao(async (tx) => {
            const pedidos = tx.criarPedidoPeriodoRepository();
            const pedido = this.exigirPendenteDa(await pedidos.travar(codigoPedido), codigoUsuario);
            let periodo: PeriodoArea;
            try {
                periodo = await new GerirPeriodosArea(tx).criar(
                    codigoUsuario,
                    { codigoArea: pedido.area.codigo, codigoCargo: pedido.cargo?.codigo ?? null, inicio: pedido.inicio, fim: pedido.fim },
                    gestor.codigo,
                );
            } catch (erro) {
                if (erro instanceof ErroValidacao) throw new ErroConflito(erro.message, erro.codigo);
                // Gravação simultânea de um período que cruza: a constraint de exclusão barra o INSERT e aborta a
                // transação (23P01; a consulta seguinte, da mensagem com as datas, falha com 25P02).
                if (["23P01", "25P02"].includes((erro as { code?: string })?.code ?? "")) {
                    throw new ErroConflito(MENSAGENS_DE_ERRO.PERIODO.SOBREPOSTO_SEM_DATAS, "PERIODO_SOBREPOSTO");
                }
                throw erro;
            }
            const decisao: DecisaoPedido = {
                situacao: "aprovado",
                motivoRecusa: null,
                decididoPor: gestor.codigo,
                decididoEm: this.agora(),
                codigoPeriodo: periodo.codigo,
            };
            await pedidos.decidir(pedido.codigo, decisao);
            await avisarDecisaoDoPedido(tx, pedido, "periodo_aprovado", gestor.codigo);
            return { pedido: await this.resposta(new PedidoPeriodo({ ...pedido, ...decisao }), gestor, alvo, tx), periodo };
        });
    }

    async recusar(
        codigoUsuario: string,
        codigoPedido: string,
        motivo: unknown,
        gestor: UsuarioAutenticado,
    ): Promise<PedidoPeriodoResposta> {
        const alvo = await this.exigirDecidir(codigoUsuario, codigoPedido, gestor);
        const texto = typeof motivo === "string" ? motivo.trim() : "";
        if (!texto) throw new ErroValidacao(M.MOTIVO_OBRIGATORIO, "MOTIVO_OBRIGATORIO");
        if (texto.length > MOTIVO_MAXIMO) throw new ErroValidacao(M.MOTIVO_LONGO(MOTIVO_MAXIMO), "MOTIVO_LONGO");
        return this.factory.emTransacao(async (tx) => {
            const pedidos = tx.criarPedidoPeriodoRepository();
            const pedido = this.exigirPendenteDa(await pedidos.travar(codigoPedido), codigoUsuario);
            const decisao: DecisaoPedido = {
                situacao: "recusado",
                motivoRecusa: texto,
                decididoPor: gestor.codigo,
                decididoEm: this.agora(),
                codigoPeriodo: null,
            };
            await pedidos.decidir(pedido.codigo, decisao);
            await avisarDecisaoDoPedido(tx, pedido, "periodo_recusado", gestor.codigo);
            return this.resposta(new PedidoPeriodo({ ...pedido, ...decisao }), gestor, alvo, tx);
        });
    }

    /**
     * Quem decide: gere a pessoa e, se o pedido tem cargo, está acima dele (a posição atual do cargo, como nos
     * períodos). Conferido antes de travar; 403 vem antes do 409 de pedido já decidido.
     */
    private async exigirDecidir(codigoUsuario: string, codigoPedido: string, gestor: UsuarioAutenticado): Promise<AlvoDaHierarquia> {
        const alvo = await alvoNaHierarquia(this.factory, await this.pessoa(codigoUsuario));
        exigirGerirPessoa(gestor, alvo);
        const pedido = await this.factory.criarPedidoPeriodoRepository().buscarPorCodigo(codigoPedido);
        if (pedido?.codigoUsuario === codigoUsuario) exigirDarCargo(gestor, pedido.cargo);
        return alvo;
    }

    /** Sumiu (cancelado) ou já decidido = 409; de outra pessoa = 404, como se não existisse. */
    private exigirPendenteDa(pedido: PedidoPeriodo | null, codigoUsuario: string): PedidoPeriodo {
        if (!pedido) throw new ErroConflito(M.JA_DECIDIDO, "PEDIDO_JA_DECIDIDO");
        if (pedido.codigoUsuario !== codigoUsuario) throw new ErroNaoEncontrado("Pedido não encontrado.");
        if (!pedido.pendente) throw new ErroConflito(M.JA_DECIDIDO, "PEDIDO_JA_DECIDIDO");
        return pedido;
    }

    private async pessoa(codigoUsuario: string): Promise<Usuario> {
        const pessoa = await this.factory.criarUsuarioRepository().buscarPorCodigo(codigoUsuario);
        if (!pessoa) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);
        return pessoa;
    }

    private async resposta(
        p: PedidoPeriodo,
        quem: UsuarioAutenticado,
        alvo: AlvoDaHierarquia,
        factory: RepositoryFactoryInterface = this.factory,
    ): Promise<PedidoPeriodoResposta> {
        const decisor = p.decididoPor ? await factory.criarUsuarioRepository().buscarPorCodigo(p.decididoPor) : null;
        return {
            codigo: p.codigo,
            codigoUsuario: p.codigoUsuario,
            area: p.area,
            cargo: p.cargo ? { codigo: p.cargo.codigo, nome: p.cargo.nome } : null,
            inicio: p.inicio,
            fim: p.fim,
            situacao: p.situacao,
            motivoRecusa: p.motivoRecusa,
            criadoEm: p.criadoEm,
            decididoEm: p.decididoEm,
            decididoPorNome: decisor ? decisor.nomeExibicao || decisor.nome : null,
            podeDecidir: p.pendente && podeDecidirPedido(quem, alvo, p.cargo),
        };
    }
}
