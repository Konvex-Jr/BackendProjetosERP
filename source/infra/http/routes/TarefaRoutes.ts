import { PapelColuna } from "../../../domain/enum/ColunaProjeto";
import { hoje } from "../../../shared/datas";
import { lerDataObrigatoria } from "../../../shared/entradas";
import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import StatusTarefa from "../../../domain/enum/StatusTarefa";
import Tarefa from "../../../domain/entity/Tarefa";
import ComentarioTarefa from "../../../domain/entity/ComentarioTarefa";
import { DonoAnexo } from "../../../domain/enum/Anexo";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import ListarTarefas from "../../../useCases/tarefas/ListarTarefas";
import CriarTarefa from "../../../useCases/tarefas/CriarTarefa";
import EditarTarefa from "../../../useCases/tarefas/EditarTarefa";
import AlterarStatusTarefa from "../../../useCases/tarefas/AlterarStatusTarefa";
import CorrigirConclusao from "../../../useCases/tarefas/CorrigirConclusao";
import MoverTarefa from "../../../useCases/tarefas/MoverTarefa";
import MarcarItemChecklist from "../../../useCases/tarefas/MarcarItemChecklist";
import { arquivada } from "../../../domain/service/arquivamento";
import LixeiraTarefas from "../../../useCases/tarefas/LixeiraTarefas";
import { exigirAutenticado, Permissao, temPermissao, UsuarioAutenticado } from "../../../shared/seguranca/permissoes";
import { ErroProibido } from "../../../shared/erros/ErroProibido";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";
import ListarProjetos from "../../../useCases/projetos/ListarProjetos";
import { acessoAoProjeto, exigirAcessoCompleto } from "../../../shared/seguranca/visibilidadeProjetos";
import { temCamposDeCronograma } from "../../../useCases/tarefas/conferirCronograma";
import { papelNoProjeto, regrasTarefa, RegrasTarefa } from "../../../shared/seguranca/regrasTarefa";
import { contextosDasTarefas } from "../../../useCases/tarefas/contextoTarefa";
import { carregarTarefa } from "../../../useCases/tarefas/carregarTarefa";
import { avisarAprovacao, avisarTarefaRecebida } from "../../../useCases/avisos/registrarAvisos";
import { lerHistorico, registrarEvento } from "../../../useCases/tarefas/HistoricoTarefa";

const TAREFA_NAO_ENCONTRADA = "Tarefa não encontrada.";

/** Itens do checklist do corpo (criar e editar). Ausente = undefined; o que não é lista ou item é 400, nunca 500. */
function lerChecklist(valor: unknown) {
    if (valor === undefined || valor === null) return undefined;
    if (!Array.isArray(valor)) throw new ErroValidacao("O checklist (checklist) deve ser uma lista de itens.", "CHECKLIST_INVALIDO");
    return valor.map((item: any) => {
        if (!item || typeof item !== "object") {
            throw new ErroValidacao("Cada item do checklist (checklist) deve ser um objeto com texto.", "CHECKLIST_INVALIDO");
        }
        return {
            codigo: typeof (item.codigo ?? item.id) === "string" ? (item.codigo ?? item.id) : undefined,
            texto: item.texto,
            feito: Boolean(item.feito),
            codigoResponsavel: item.codigoResponsavel,
        };
    });
}

/**
 * Predecessoras do corpo (sessão 33a). `dependeDe` (lista) vale mais; nula ou vazia limpa. Sem ela, o campo antigo
 * `codigoDependencia` (front antigo em cache) só conta se for texto (vira lista de um) ou lista; nulo ou ausente
 * mantém as atuais: o front antigo manda nulo ao ler a lista nova, e isso não pode apagar as predecessoras.
 */
function lerDependencias(body: any): string[] | undefined {
    const lista = (valor: unknown): string[] => {
        if (Array.isArray(valor) && valor.every((c) => typeof c === "string")) return valor;
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.DEPENDENCIAS_INVALIDAS, "DEPENDENCIAS_INVALIDAS");
    };
    if (body.dependeDe !== undefined) return body.dependeDe === null ? [] : lista(body.dependeDe);
    const antigo = body.codigoDependencia;
    if (antigo === undefined || antigo === null) return undefined;
    return typeof antigo === "string" ? [antigo] : lista(antigo);
}

/** Campos do cronograma do corpo (sessão 33a). Ausente = undefined (mantém ao editar); tipo errado = 400. */
function lerCronograma(body: any): {
    codigoFase?: string | null;
    prontoQuando?: string | null;
    horasEstimadas?: number | null;
    requisitos?: string[];
} {
    const { codigoFase, prontoQuando, horasEstimadas } = body;
    // Sessão 33b: lista de códigos; nulo = nenhum; ausente = mantém (editar) ou nenhum (criar).
    let requisitos: string[] | undefined;
    if (body.requisitos === null) requisitos = [];
    else if (body.requisitos !== undefined) {
        if (!Array.isArray(body.requisitos) || !body.requisitos.every((c: unknown) => typeof c === "string")) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.REQUISITOS_INVALIDOS, "REQUISITOS_INVALIDOS");
        }
        requisitos = body.requisitos;
    }
    if (codigoFase !== undefined && codigoFase !== null && typeof codigoFase !== "string") {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.FASE_INVALIDA_FORMATO, "FASE_INVALIDA");
    }
    if (prontoQuando !== undefined && prontoQuando !== null && typeof prontoQuando !== "string") {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.PRONTO_QUANDO_INVALIDO, "PRONTO_QUANDO_INVALIDO");
    }
    // Número de verdade ou nulo; o resto (texto, lista) o construtor da tarefa recusa com HORAS_INVALIDAS.
    return { codigoFase, prontoQuando, horasEstimadas, ...(requisitos !== undefined ? { requisitos } : {}) };
}

/** Tarefas e comentários. Quem pode o quê: `regrasTarefa.ts` (sessões 8b, 20 e 23b). */
export default class TarefaRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    private async carregar(usuario: UsuarioAutenticado, codigo: string): Promise<{ tarefa: Tarefa; regras: RegrasTarefa }> {
        const { tarefa, projeto, regras } = await carregarTarefa(this.factory, usuario, codigo);
        // Quem só vê o cartão do projeto (inclusive a gestão de fora) e não é responsável recebe o mesmo 404 da tarefa inexistente: a tarefa e o que há nela não são revelados.
        if (projeto && !regras.ver && acessoAoProjeto(usuario, projeto) !== "completo") {
            throw new ErroNaoEncontrado(TAREFA_NAO_ENCONTRADA);
        }
        return { tarefa, regras };
    }

    /** Editar e excluir: quem organiza ou o participante que criou a tarefa (sessão 24b). */
    private async exigirEditar(usuario: UsuarioAutenticado, codigo: string) {
        const r = await this.carregar(usuario, codigo);
        if (!r.regras.editar) throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.SEM_PERMISSAO_EDITAR);
        return r;
    }

    /**
     * Acrescenta `quantidadeAnexos` (uma consulta para todas) e, desde a 32a, `pode`: o que a pessoa pode fazer
     * em cada tarefa (a tela obedece; as rotas conferem de novo).
     */
    private async comAnexos(tarefas: Tarefa[], usuario: UsuarioAutenticado) {
        const contagem = await this.factory.criarAnexoRepository().contarPorDonos(
            DonoAnexo.TAREFA,
            tarefas.map((t) => t.codigo),
        );
        const codigos = [...new Set(tarefas.map((t) => t.projeto.codigo))];
        const repo = this.factory.criarProjetoRepository();
        const lista =
            codigos.length > 3 ? await repo.listar() : (await Promise.all(codigos.map((c) => repo.buscarPorCodigo(c)))).filter((p) => !!p);
        const projetos = new Map(lista.map((p) => [p!.codigo, p!]));
        const contexto = await contextosDasTarefas(this.factory, tarefas);
        return tarefas.map((t) => {
            const projeto = projetos.get(t.projeto.codigo) ?? null;
            const r = regrasTarefa(usuario, t, projeto, contexto(t, projeto));
            const pode = {
                cronograma: r.cronograma,
                editar: r.editar,
                mudarStatus: r.mudarStatus,
                reordenar: r.reordenar,
                aprovar: r.aprovar,
                concluiDireto: r.concluiDireto,
                retirar: r.retirar,
                comentar: r.comentar,
            };
            return { ...t.toJSON(), quantidadeAnexos: contagem.get(t.codigo) ?? 0, pode };
        });
    }

    private async comAnexosDe(tarefa: Tarefa, usuario: UsuarioAutenticado) {
        return (await this.comAnexos([tarefa], usuario))[0];
    }

    /** Resposta das gravações: a tarefa como as listas a mostram (com anexos e `pode`). */
    private async comAvisos(usuario: UsuarioAutenticado, _antes: Tarefa | null, depois: Tarefa) {
        return this.comAnexosDe(depois, usuario);
    }

    private async usuarioAtual(usuario: UsuarioAutenticado) {
        return this.factory.criarUsuarioRepository().buscarPorCodigo(usuario.codigo);
    }

    init(): void {
        this.http.route("get", "/tarefas", true, async (_params: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            const minhas = query?.minhas === "true" || query?.minhas === "1";
            const lidas = await new ListarTarefas(this.factory).execute({
                codigoProjeto: query?.codigoProjeto,
                codigoResponsavel: minhas ? usuario.codigo : query?.codigoResponsavel,
                status: query?.status,
            });
            // Sessão 32b: concluídas há mais de 14 dias só com `arquivadas=incluir` (a tela liga "Mostrar arquivadas").
            const dia = hoje();
            const tarefas = query?.arquivadas === "incluir" ? lidas : lidas.filter((t) => !arquivada(t, dia));
            // Sessão 31a: todo projeto é fechado. Só vão tarefas de projetos que a pessoa abre (equipe atual ou
            // antiga, cargo, geral), pelo projeto de hoje, não o que veio junto da tarefa.
            const projetos = new Map((await this.factory.criarProjetoRepository().listar()).map((p) => [p.codigo, p]));
            const abre = (t: Tarefa) => {
                const projeto = projetos.get(t.projeto.codigo);
                return !!projeto && acessoAoProjeto(usuario, projeto) === "completo";
            };
            // Lista de um projeto (ex.: o geral de outra área, aberto a todos desde 25/11): todas as tarefas dele.
            if (query?.codigoProjeto) return this.comAnexos(tarefas.filter(abre), usuario);
            // Sem filtro de projeto, o geral de outra área (aberto a todos) só entra para quem abre todos os projetos.
            const meus = new Set((await new ListarProjetos(this.factory).execute({ codigoUsuario: usuario.codigo })).map((p) => p.codigo));
            const todos = temPermissao(usuario, Permissao.PROJETOS_ABRIR_TODOS);
            return this.comAnexos(
                tarefas.filter((t) => abre(t) && (todos || !projetos.get(t.projeto.codigo)?.geralDaArea || meus.has(t.projeto.codigo))),
                usuario,
            );
        });

        this.http.route("post", "/tarefas", true, async (_params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            let codigosResponsaveis: string[] = body.codigosResponsaveis ?? [];
            // Toda tarefa tem projeto (sessão 23b): sem ele, 400 para todos, antes da permissão. `categoria` é ignorada.
            if (!body.codigoProjeto) throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.PROJETO_OBRIGATORIO, "PROJETO_OBRIGATORIO");
            const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(body.codigoProjeto);
            if (projeto) exigirAcessoCompleto(usuario, projeto);
            const papel = papelNoProjeto(usuario, projeto);
            if (papel === "nenhum") throw new ErroProibido("Você só pode criar tarefas em projetos de cuja equipe faz parte.");
            // Sessão 32a: todos da equipe criam com responsáveis da equipe (o CriarTarefa recusa quem está fora);
            // sem ninguém escolhido, o participante fica como responsável.
            if (papel === "participante" && codigosResponsaveis.length === 0) codigosResponsaveis = [usuario.codigo];
            // Sessão 33b: cronograma só do líder e da gestão (o geral, sem cronograma, fica de fora).
            const cronograma = lerCronograma(body);
            const codigosDependencias = lerDependencias(body);
            if (
                papel === "participante" &&
                !projeto?.geralDaArea &&
                temCamposDeCronograma({ ...cronograma, dependeDe: codigosDependencias })
            ) {
                throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.CRONOGRAMA_SO_LIDER, "CRONOGRAMA_SO_LIDER");
            }
            const autor = await this.usuarioAtual(usuario);
            // Sessão 32a: criar já em "Em análise" ou "Concluído" só para quem tem tarefas.aprovar; os demais
            // criam como pedido de revisão (Em análise), e quem aprova é avisado.
            const colunaPedida = projeto && body.codigoColuna ? projeto.colunas.find((c) => c.codigo === body.codigoColuna) : undefined;
            const virouPedido =
                !!projeto &&
                !!colunaPedida &&
                (colunaPedida.papel === PapelColuna.ANALISE ||
                    (colunaPedida.papel === PapelColuna.CONCLUIDA && !temPermissao(usuario, Permissao.TAREFAS_APROVAR)));
            const codigoColuna = virouPedido ? projeto!.colunaEmAnalise.codigo : (body.codigoColuna ?? null);
            // Tarefa e aviso saem juntos: se um falha, nenhum fica.
            const criada = await this.factory.emTransacao(async (tx) => {
                const nova = await new CriarTarefa(tx).execute({
                    codigoProjeto: body.codigoProjeto,
                    titulo: body.titulo ?? "",
                    dataInicio: lerDataObrigatoria(body.dataInicio, "dataInicio"),
                    dataFim: lerDataObrigatoria(body.dataFim, "dataFim"),
                    codigoColuna,
                    descricao: body.descricao ?? null,
                    codigosResponsaveis,
                    checklist: lerChecklist(body.checklist),
                    criadaPor: autor,
                    codigosDependencias,
                    ...cronograma,
                });
                await avisarTarefaRecebida(tx, null, nova, usuario.codigo);
                if (virouPedido) await avisarAprovacao(tx, "pedido", nova, projeto!, usuario.codigo);
                return nova;
            });
            return this.comAvisos(usuario, null, criada);
        });

        this.http.route("put", "/tarefas/:codigo", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa: antes, regras } = await this.exigirEditar(usuario, params.codigo);
            const quem = await this.usuarioAtual(usuario);
            const editada = await this.factory.emTransacao(async (tx) => {
                const nova = await new EditarTarefa(tx).execute({
                    codigo: params.codigo,
                    titulo: body.titulo,
                    dataInicio: lerDataObrigatoria(body.dataInicio, "dataInicio"),
                    dataFim: lerDataObrigatoria(body.dataFim, "dataFim"),
                    status: body.status as StatusTarefa,
                    codigoColuna: body.codigoColuna ?? null,
                    descricao: body.descricao ?? null,
                    codigosResponsaveis: body.codigosResponsaveis ?? [],
                    manterResponsaveis: !regras.organizar,
                    manterSituacao: !regras.mudarStatus,
                    dataConclusao: body.dataConclusao ? lerDataObrigatoria(body.dataConclusao, "dataConclusao") : undefined,
                    codigosDependencias: lerDependencias(body),
                    ...lerCronograma(body),
                    checklist: lerChecklist(body.checklist),
                    quem,
                    regras,
                });
                await avisarTarefaRecebida(tx, antes, nova, usuario.codigo);
                return nova;
            });
            return this.comAvisos(usuario, antes, editada);
        });

        this.http.route("patch", "/tarefas/:codigo/status", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa: antes, regras } = await this.carregar(usuario, params.codigo);
            if (!regras.mudarStatus && !regras.aprovar) {
                throw new ErroProibido("Você só pode concluir ou reabrir tarefas em que é responsável.");
            }
            return this.comAvisos(
                usuario,
                antes,
                await new AlterarStatusTarefa(this.factory).execute(
                    params.codigo,
                    body.status as StatusTarefa,
                    regras,
                    hoje(),
                    await this.usuarioAtual(usuario),
                    // Sessão 32c: opcional; o painel do sininho manda "analise" ao aprovar (409 TAREFA_MUDOU se saiu dela).
                    body.statusEsperado === undefined || body.statusEsperado === null ? undefined : (body.statusEsperado as StatusTarefa),
                ),
            );
        });

        // Sessão 32a: coluna e posição (`antesDe`: código da tarefa que fica logo depois; nulo = fim). A regra da
        // aprovação está em `destinoNoQuadro` (403 sem permissão; 409 QUADRO_MUDOU se `antesDe` saiu da coluna).
        this.http.route("patch", "/tarefas/:codigo/coluna", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa: antes, regras } = await this.carregar(usuario, params.codigo);
            if (typeof body.codigoColuna !== "string") {
                throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.COLUNA_OBRIGATORIA, "COLUNA_OBRIGATORIA");
            }
            if (body.antesDe !== undefined && body.antesDe !== null && typeof body.antesDe !== "string") {
                throw new ErroValidacao(MENSAGENS_DE_ERRO.TAREFA.ANTES_DE_INVALIDO, "ANTES_DE_INVALIDO");
            }
            const movida = await new MoverTarefa(this.factory).execute(params.codigo, body.codigoColuna, regras, {
                antesDe: body.antesDe ?? null,
                hoje: hoje(),
                quem: await this.usuarioAtual(usuario),
            });
            return this.comAvisos(usuario, antes, movida);
        });

        // Corrige a data de conclusão: quem pode mudar a situação (responsável, líder, gestão) ou editar.
        this.http.route("patch", "/tarefas/:codigo/conclusao", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa: antes, regras } = await this.carregar(usuario, params.codigo);
            if (!regras.mudarStatus && !regras.editar) throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.SEM_PERMISSAO_EDITAR);
            const data = lerDataObrigatoria(body.dataConclusao, "dataConclusao");
            return this.comAvisos(
                usuario,
                antes,
                await new CorrigirConclusao(this.factory).execute(params.codigo, data, hoje(), usuario.codigo),
            );
        });

        // Marcar item: grava na hora para quem muda a situação (responsável, líder, gestão) ou edita a tarefa.
        this.http.route("patch", "/tarefas/:codigo/checklist/:item", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa: antes, regras } = await this.carregar(usuario, params.codigo);
            if (!regras.mudarStatus && !regras.editar) throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.SEM_PERMISSAO_EDITAR);
            return this.comAvisos(
                usuario,
                antes,
                await new MarcarItemChecklist(this.factory).execute(params.codigo, params.item, body.feito, usuario.codigo),
            );
        });

        this.http.route("delete", "/tarefas/:codigo", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa } = await this.exigirEditar(usuario, params.codigo);
            return new LixeiraTarefas(this.factory).excluir(usuario, tarefa);
        });

        // Lixeira (sessão 32b): quem excluiu ou quem pode editar a tarefa traz de volta (404 se não está na lixeira).
        this.http.route("post", "/tarefas/:codigo/restaurar", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const restaurada = await new LixeiraTarefas(this.factory).restaurar(usuario, params.codigo);
            return this.comAnexosDe(restaurada, usuario);
        });

        // Histórico (sessão 32b): quem vê a tarefa; quem não vê recebe 404 (como a tarefa inexistente).
        this.http.route("get", "/tarefas/:codigo/historico", true, async (params: any, body: any) => {
            const { tarefa, regras } = await this.carregar(exigirAutenticado(body.user), params.codigo);
            if (!regras.ver) throw new ErroNaoEncontrado(TAREFA_NAO_ENCONTRADA);
            return lerHistorico(this.factory, tarefa);
        });

        // Comentários (sessão 8b)
        this.http.route("get", "/tarefas/:codigo/comentarios", true, async (params: any, body: any) => {
            const { regras } = await this.carregar(exigirAutenticado(body.user), params.codigo);
            if (!regras.ver) throw new ErroProibido("Você só pode ver os projetos de que participa.");
            return this.factory.criarComentarioTarefaRepository().listarPorTarefa(params.codigo);
        });

        this.http.route("post", "/tarefas/:codigo/comentarios", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const { tarefa, regras } = await this.carregar(usuario, params.codigo);
            if (!regras.comentar) throw new ErroProibido("Só a equipe atual do projeto comenta nas tarefas.");
            const autor = await this.usuarioAtual(usuario);
            if (!autor) throw new ErroNaoEncontrado("Pessoa não encontrada.");
            return this.factory.emTransacao(async (tx) => {
                const criado = await tx.criarComentarioTarefaRepository().criar(new ComentarioTarefa(params.codigo, autor, body.texto));
                await registrarEvento(tx, tarefa, usuario.codigo, {
                    tipo: "comentario",
                    dados: { acao: "incluido", codigoComentario: criado.codigo, texto: criado.texto },
                });
                return criado;
            });
        });

        this.http.route("delete", "/tarefas/:codigo/comentarios/:codigoComentario", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body.user);
            const repo = this.factory.criarComentarioTarefaRepository();
            const comentario = await repo.buscarPorCodigo(params.codigoComentario);
            if (!comentario || comentario.codigoTarefa !== params.codigo) throw new ErroNaoEncontrado("Comentário não encontrado.");
            const { tarefa, regras } = await this.carregar(usuario, params.codigo);
            if (comentario.autor.codigo !== usuario.codigo && !regras.organizar) {
                throw new ErroProibido("Você só pode apagar os próprios comentários.");
            }
            await this.factory.emTransacao(async (tx) => {
                await tx.criarComentarioTarefaRepository().excluir(comentario.codigo);
                await registrarEvento(tx, tarefa, usuario.codigo, {
                    tipo: "comentario",
                    dados: { acao: "excluido", codigoComentario: comentario.codigo, texto: comentario.texto },
                });
            });
            return { ok: true };
        });
    }
}
