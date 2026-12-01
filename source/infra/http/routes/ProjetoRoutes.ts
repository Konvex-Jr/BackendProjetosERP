import Projeto from "../../../domain/entity/Projeto";
import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import StatusProjeto from "../../../domain/enum/StatusProjeto";
import PrioridadeProjeto from "../../../domain/enum/PrioridadeProjeto";
import TipoProjeto from "../../../domain/enum/TipoProjeto";
import { ErroValidacao } from "../../../shared/erros/ErroValidacao";
import ListarProjetos from "../../../useCases/projetos/ListarProjetos";
import CriarProjeto from "../../../useCases/projetos/CriarProjeto";
import EditarProjeto from "../../../useCases/projetos/EditarProjeto";
import ExcluirProjeto from "../../../useCases/projetos/ExcluirProjeto";
import AlternarStatusProjeto from "../../../useCases/projetos/AlternarStatusProjeto";
import {
    AdicionarParticipante,
    DefinirLider,
    EditarDatasParticipacao,
    EditarParticipacao,
    EncerrarParticipacao,
} from "../../../useCases/projetos/Equipe";
import { EntradaDetalhesProjeto } from "../../../useCases/projetos/dadosProjeto";
import { exigirAutenticado, exigirPermissao, Permissao, temPermissao, UsuarioAutenticado } from "../../../shared/seguranca/permissoes";
import LixeiraTarefas from "../../../useCases/tarefas/LixeiraTarefas";
import { acessoAoProjeto, exigirAcessoCompleto, exigirNaoSeTrancar } from "../../../shared/seguranca/visibilidadeProjetos";
import { lerData, lerDataObrigatoria, lerEnum, lerInteiro, lerLista } from "../../../shared/entradas";
import { cartaoProjeto } from "../../../useCases/projetos/cartaoProjeto";
import { hoje } from "../../../shared/datas";
import { normalizarBusca } from "../../../shared/texto";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { ErroProibido } from "../../../shared/erros/ErroProibido";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";
import GerirFasesProjeto from "../../../useCases/projetos/GerirFasesProjeto";
import GerirRequisitos from "../../../useCases/projetos/GerirRequisitos";
import GerirColunasProjeto from "../../../useCases/projetos/GerirColunasProjeto";
import { papelNoProjeto } from "../../../shared/seguranca/regrasTarefa";

/** Tipo vindo da API (ausente = não informado); outro valor é 400 TIPO_PROJETO_INVALIDO. */
function lerTipo(valor: unknown): TipoProjeto | undefined {
    if (valor === undefined || valor === null || valor === "") return undefined;
    if (!Object.values(TipoProjeto).includes(valor as TipoProjeto)) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.PROJETO.TIPO_INVALIDO, "TIPO_PROJETO_INVALIDO");
    }
    return valor as TipoProjeto;
}

function lerDetalhes(body: any): EntradaDetalhesProjeto {
    return {
        referencia: body.referencia,
        objetivo: body.objetivo,
        clientes: body.clientes,
        codigoClasse: body.codigoClasse === undefined ? undefined : body.codigoClasse ? String(body.codigoClasse) : null,
        prioridade: lerEnum(body.prioridade, PrioridadeProjeto, "prioridade"),
        tipo: lerTipo(body.tipo),
        progresso: lerInteiro(body.progresso, "progresso"),
        codigoArea: body.codigoArea,
        tags: body.tags === undefined ? undefined : lerLista(body.tags),
    };
}

/** Clientes (31b): só quem tem clientes.ver manda a lista (que traz telefone e e-mail). */
function exigirPodeAlterarClientes(usuario: UsuarioAutenticado, body: any): void {
    if (body?.clientes !== undefined && !temPermissao(usuario, Permissao.CLIENTES_VER)) {
        throw new ErroProibido(MENSAGENS_DE_ERRO.PROJETO.CLIENTES_SEM_PERMISSAO);
    }
}

/** Projetos e equipe (RF-020 a RF-024). Gestores veem todos; membro vê os de que participa ou participou. Escrita para gestores. */
export default class ProjetoRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    /**
     * Monta a resposta de cada projeto conforme o acesso da pessoa (sessão 27a): completo (`toJSON` + contagem
     * de tarefas) ou cartão (`cartaoProjeto`, lista fechada).
     * O frontend calcula o progresso com a contagem de todas as tarefas do projeto; antes usava só as
     * carregadas, e o membro, que recebe só as dele, via outro % (revisão de 12/11/2026).
     * Cartão: o filtro de pessoa o descarta (revelaria a equipe); o de líder o mantém (o líder está no
     * cartão, sessão 27b); o de área vale só para o
     * interno (só ele mostra a área no cartão); a busca só vale pelo nome (referência e cliente não podem servir de pista).
     */
    private async paraResposta(
        usuario: UsuarioAutenticado,
        projetos: Projeto[],
        filtro: { codigoUsuario?: string; codigoArea?: string; codigoLider?: string; busca?: string } = {},
    ) {
        const acessos = projetos.map((p) => ({ projeto: p, acesso: acessoAoProjeto(usuario, p) }));
        const busca = normalizarBusca(filtro.busca);
        const cartaoServe = (p: Projeto) =>
            !filtro.codigoUsuario &&
            (!filtro.codigoArea || p.tipo === TipoProjeto.INTERNO) &&
            (!busca || normalizarBusca(p.nome).includes(busca));
        const visiveis = acessos.filter((a) => a.acesso === "completo" || cartaoServe(a.projeto));
        // Contagem de todos os visíveis: o cartão também mostra o % de progresso (31b).
        const contagem = await this.factory.criarTarefaRepository().contarPorProjetos(
            visiveis.map((a) => a.projeto.codigo),
            hoje(),
        );
        const veContatos = temPermissao(usuario, Permissao.CLIENTES_VER);
        return visiveis.map(({ projeto, acesso }) => {
            const tarefas = contagem.get(projeto.codigo) ?? { total: 0, concluidas: 0, atrasadas: 0, semana: 0 };
            if (acesso !== "completo") return cartaoProjeto(projeto, tarefas);
            // Telefone e e-mail dos clientes só para quem tem clientes.ver (toJSON manda só nome e empresa).
            return { ...projeto.toJSON(), ...(veContatos ? { clientes: projeto.clientes } : {}), tarefas };
        });
    }

    /**
     * Rotas de escrita: carrega o projeto (404 se não existe) e exige o acesso completo, depois da
     * permissão da ação. Quem só tem o cartão recebe 403 PROJETO_SEM_ACESSO.
     */
    private async carregarParaEscrita(usuario: UsuarioAutenticado, codigo: string): Promise<Projeto> {
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(codigo);
        if (!projeto) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
        exigirAcessoCompleto(usuario, projeto);
        return projeto;
    }

    init(): void {
        const f = this.factory;

        this.http.route("get", "/projetos", true, async (_p: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            const filtro = {
                codigoUsuario: query?.codigoUsuario || undefined,
                codigoArea: query?.codigoArea || undefined,
                codigoLider: query?.codigoLider || undefined,
                busca: query?.busca || undefined,
            };
            const tipo = lerTipo(query?.tipo);
            // Todos os projetos (sessão 27a): cada um sai completo ou como cartão. O filtro de pessoa vale
            // como veio; os cartões que ele traria são descartados em paraResposta.
            const projetos = await new ListarProjetos(f).execute({
                status: lerLista(query?.status).map((s) => lerEnum(s, StatusProjeto, "status")!),
                ...filtro,
                tipo,
            });
            return this.paraResposta(usuario, projetos, filtro);
        });

        // Lixeira de tarefas do projeto (sessão 32b): quem abre o projeto (403 PROJETO_SEM_ACESSO para os demais).
        this.http.route("get", "/projetos/:codigo/lixeira", true, async (params: any, body: any) =>
            new LixeiraTarefas(f).listar(exigirAutenticado(body?.user), params.codigo),
        );
        // Esvaziar (29/11): apaga de vez as que a pessoa pode restaurar; devolve { apagadas, mantidas }.
        this.http.route("delete", "/projetos/:codigo/lixeira", true, async (params: any, body: any) =>
            new LixeiraTarefas(f).esvaziar(exigirAutenticado(body?.user), params.codigo),
        );

        this.http.route("get", "/projetos/:codigo", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body?.user);
            const projeto = await f.criarProjetoRepository().buscarPorCodigo(params.codigo);
            if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
            // Completo ou cartão, sempre 200: o nome do projeto é público para quem está logado.
            return (await this.paraResposta(usuario, [projeto]))[0];
        });

        this.http.route("post", "/projetos", true, async (_p: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            exigirPodeAlterarClientes(usuario, body);
            // Líder na criação (sessão 27b): entra na equipe junto.
            const codigoLider = body.codigoLider ? String(body.codigoLider) : undefined;
            const codigosMembros = [...new Set([...lerLista(body.codigosMembros), ...(codigoLider ? [codigoLider] : [])])];
            // Sessão 31a: todo projeto é fechado; quem cria não pode ficar de fora do que acabou de criar.
            exigirNaoSeTrancar(usuario, {
                participacoes: codigosMembros.map((codigo) => ({ usuario: { codigo }, ativa: true })),
                area: body.codigoArea ? { codigo: String(body.codigoArea) } : null,
            });
            const criado = await new CriarProjeto(f).execute({
                criadoPor: usuario.codigo,
                nome: body.nome,
                descricao: body.descricao,
                dataInicio: lerDataObrigatoria(body.dataInicio, "dataInicio"),
                dataFim: lerDataObrigatoria(body.dataFim, "dataFim"),
                status: lerEnum(body.status, StatusProjeto, "status"),
                codigosMembros,
                codigoLider,
                ...lerDetalhes(body),
            });
            return (await this.paraResposta(usuario, [criado]))[0];
        });

        this.http.route("put", "/projetos/:codigo", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            const projeto = await this.carregarParaEscrita(usuario, params.codigo);
            exigirPodeAlterarClientes(usuario, body);
            // Ausente = não mexe na equipe; presente = a equipe que fica.
            const codigosMembros = body.codigosMembros === undefined ? undefined : lerLista(body.codigosMembros);
            // Sessão 31a (revisão): trocar a área não pode deixar quem edita sem acesso ao projeto.
            const codigoArea = body.codigoArea === undefined ? undefined : body.codigoArea ? String(body.codigoArea) : null;
            if (codigoArea !== undefined && codigoArea !== (projeto.area?.codigo ?? null)) {
                exigirNaoSeTrancar(usuario, {
                    participacoes: codigosMembros
                        ? codigosMembros.map((codigo) => ({ usuario: { codigo }, ativa: true }))
                        : projeto.participacoes,
                    area: codigoArea ? { codigo: codigoArea } : null,
                    lideresDaArea: projeto.lideresDaArea,
                    geralDaArea: projeto.geralDaArea,
                });
            }
            const editado = await new EditarProjeto(f).execute({
                codigo: params.codigo,
                nome: body.nome,
                descricao: body.descricao,
                dataInicio: lerDataObrigatoria(body.dataInicio, "dataInicio"),
                dataFim: lerDataObrigatoria(body.dataFim, "dataFim"),
                status: lerEnum(body.status, StatusProjeto, "status"),
                codigosMembros,
                ...lerDetalhes(body),
            });
            return (await this.paraResposta(usuario, [editado]))[0];
        });

        this.http.route("patch", "/projetos/:codigo/status", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new AlternarStatusProjeto(f).execute(params.codigo, lerEnum(body.status, StatusProjeto, "status"));
        });

        // Excluir apaga também as tarefas; prefira o status Arquivado. Só diretores.
        this.http.route("delete", "/projetos/:codigo", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(
                body.user,
                Permissao.PROJETOS_EXCLUIR,
                "Somente diretores excluem projetos. Use o status Arquivado.",
            );
            await this.carregarParaEscrita(usuario, params.codigo);
            return new ExcluirProjeto(f).execute(params.codigo);
        });

        // Colunas do quadro (sessão 21): o líder e a gestão. `destinos` diz para onde vão as tarefas das colunas excluídas.
        this.http.route("put", "/projetos/:codigo/colunas", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body?.user);
            const projeto = await this.carregarParaEscrita(usuario, params.codigo);
            const papel = papelNoProjeto(usuario, projeto);
            if (papel !== "gestao" && papel !== "lider") throw new ErroProibido(MENSAGENS_DE_ERRO.COLUNA.SEM_PERMISSAO);
            return new GerirColunasProjeto(f).execute({
                codigoProjeto: params.codigo,
                colunas: body.colunas,
                destinos: body.destinos,
                quem: await f.criarUsuarioRepository().buscarPorCodigo(usuario.codigo),
            });
        });

        // Requisitos (sessão 33b): ler = acesso completo; criar, editar e excluir = líder e gestão, como as fases.
        const exigirGerirRequisitos = async (usuario: UsuarioAutenticado, codigo: string) => {
            const projeto = await this.carregarParaEscrita(usuario, codigo);
            const papel = papelNoProjeto(usuario, projeto);
            if (papel !== "gestao" && papel !== "lider")
                throw new ErroProibido(MENSAGENS_DE_ERRO.REQUISITO.SEM_PERMISSAO, "REQUISITO_SEM_PERMISSAO");
            return projeto;
        };
        this.http.route("get", "/projetos/:codigo/requisitos", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body?.user);
            await this.carregarParaEscrita(usuario, params.codigo);
            return f.criarRequisitoRepository().listarDoProjeto(params.codigo);
        });
        this.http.route("post", "/projetos/:codigo/requisitos", true, async (params: any, body: any) => {
            const projeto = await exigirGerirRequisitos(exigirAutenticado(body?.user), params.codigo);
            return new GerirRequisitos(f).criar(projeto, body?.tipo, body?.textos);
        });
        this.http.route("put", "/projetos/:codigo/requisitos/:requisito", true, async (params: any, body: any) => {
            const projeto = await exigirGerirRequisitos(exigirAutenticado(body?.user), params.codigo);
            return new GerirRequisitos(f).editar(projeto, params.requisito, body?.texto);
        });
        this.http.route("delete", "/projetos/:codigo/requisitos/:requisito", true, async (params: any, body: any) => {
            const projeto = await exigirGerirRequisitos(exigirAutenticado(body?.user), params.codigo);
            await new GerirRequisitos(f).excluir(projeto, params.requisito);
            return { ok: true };
        });

        // Fases do cronograma (sessão 33a): ler = acesso completo; gravar = líder e gestão, como as colunas.
        this.http.route("get", "/projetos/:codigo/fases", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body?.user);
            await this.carregarParaEscrita(usuario, params.codigo);
            return f.criarFaseProjetoRepository().listarDoProjeto(params.codigo);
        });
        this.http.route("put", "/projetos/:codigo/fases", true, async (params: any, body: any) => {
            const usuario = exigirAutenticado(body?.user);
            const projeto = await this.carregarParaEscrita(usuario, params.codigo);
            const papel = papelNoProjeto(usuario, projeto);
            if (papel !== "gestao" && papel !== "lider") throw new ErroProibido(MENSAGENS_DE_ERRO.FASE.SEM_PERMISSAO);
            return new GerirFasesProjeto(f).execute({ codigoProjeto: params.codigo, fases: body?.fases, conhecidas: body?.conhecidas });
        });

        // Equipe (PR-06)
        this.http.route("post", "/projetos/:codigo/membros", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new AdicionarParticipante(f).execute({
                codigoProjeto: params.codigo,
                codigoUsuario: body.codigoUsuario,
                funcao: body.funcao,
                responsabilidades: body.responsabilidades,
                dataEntrada: lerData(body.dataEntrada, "dataEntrada"),
            });
        });

        this.http.route("put", "/projetos/:codigo/membros/:codigoParticipacao", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new EditarParticipacao(f).execute({
                codigoProjeto: params.codigo,
                codigoParticipacao: params.codigoParticipacao,
                funcao: body.funcao,
                responsabilidades: body.responsabilidades,
            });
        });

        // Sessão 33a: corrigir a entrada (e a saída, de quem já saiu) na equipe.
        this.http.route("patch", "/projetos/:codigo/membros/:codigoParticipacao/datas", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new EditarDatasParticipacao(f).execute({
                codigoProjeto: params.codigo,
                codigoParticipacao: params.codigoParticipacao,
                dataEntrada: lerDataObrigatoria(body.dataEntrada, "dataEntrada"),
                dataSaida: lerData(body.dataSaida, "dataSaida"),
            });
        });

        this.http.route("post", "/projetos/:codigo/membros/:codigoParticipacao/encerrar", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new EncerrarParticipacao(f).execute({
                codigoProjeto: params.codigo,
                codigoParticipacao: params.codigoParticipacao,
                dataSaida: lerData(body.dataSaida, "dataSaida"),
            });
        });

        // Líder do projeto (sessão 8b): { codigoUsuario } da equipe atual, ou null para tirar.
        this.http.route("put", "/projetos/:codigo/lider", true, async (params: any, body: any) => {
            const usuario = exigirPermissao(body.user, Permissao.PROJETOS_EDITAR);
            await this.carregarParaEscrita(usuario, params.codigo);
            return new DefinirLider(f).execute({ codigoProjeto: params.codigo, codigoUsuario: body.codigoUsuario ?? null });
        });
    }
}
