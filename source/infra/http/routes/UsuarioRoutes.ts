import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http, { ContextoRequisicao } from "../Http";
import ModelRoutes from "./ModelRoutes";
import SenioridadeUsuario from "../../../domain/entity/SenioridadeUsuario";
import StatusPessoa from "../../../domain/enum/StatusPessoa";
import LoginUsuario, { criarLimitesLogin } from "../../../useCases/auth/LoginUsuario";
import RenovarSessao from "../../../useCases/auth/RenovarSessao";
import RetomarSessao from "../../../useCases/auth/RetomarSessao";
import RespostaComCookies from "../RespostaComCookies";
import { apagarCookieLembrete, cookieLembrete, NOME_COOKIE_LEMBRETE } from "../../../shared/seguranca/cookieLembrete";
import EncerrarSessao from "../../../useCases/auth/EncerrarSessao";
import AlterarSenha from "../../../useCases/auth/AlterarSenha";
import GerirLinkSenha from "../../../useCases/auth/GerirLinkSenha";
import PedirRedefinicaoSenha, { criarLimitePedidosSenha } from "../../../useCases/auth/PedirRedefinicaoSenha";
import { LimiteTentativas } from "../../../shared/seguranca/limiteTentativas";
import { ErroMuitasTentativas } from "../../../shared/erros/ErroMuitasTentativas";
import CriarUsuario from "../../../useCases/pessoas/CriarUsuario";
import EditarUsuario from "../../../useCases/pessoas/EditarUsuario";
import ListarUsuarios from "../../../useCases/pessoas/ListarUsuarios";
import AlterarStatusPessoa from "../../../useCases/pessoas/AlterarStatusPessoa";
import GerirFotoPerfil, { TAMANHO_MAXIMO_FOTO } from "../../../useCases/pessoas/GerirFotoPerfil";
import RespostaArquivo from "../RespostaArquivo";
import RespostaSemConteudo from "../RespostaSemConteudo";
import ObterPerfilPessoa from "../../../useCases/pessoas/ObterPerfilPessoa";
import { comAreasAtuais } from "../../../useCases/pessoas/areasAtuais";
import { alvoNaHierarquia, posicoesDosCargos } from "../../../useCases/pessoas/posicaoNaHierarquia";
import Usuario from "../../../domain/entity/Usuario";
import { EntradaPerfilPessoa, lerStatusPessoa, pendenciasPerfil } from "../../../useCases/pessoas/dadosPessoa";
import { exigirAutenticado, exigirPermissao, Permissao, temPermissao, UsuarioAutenticado } from "../../../shared/seguranca/permissoes";
import { AlvoDaHierarquia, exigirGerirPessoa, podeGerirPessoa } from "../../../shared/seguranca/hierarquia";
import { lerData, lerLista } from "../../../shared/entradas";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";
import { ErroProibido } from "../../../shared/erros/ErroProibido";
import { ErroAplicacao } from "../../../shared/erros/ErroAplicacao";
import { ErroValidacao } from "../../../shared/erros/ErroValidacao";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";

/** Lê a senioridade enviada como objeto ({ codigo }) ou como texto (codigoSenioridade). */
function lerSenioridade(body: any): SenioridadeUsuario | null {
    const codigo = body.codigoSenioridade ?? body.senioridade?.codigo ?? (typeof body.senioridade === "string" ? body.senioridade : null);
    return codigo ? new SenioridadeUsuario(String(codigo), String(body.senioridade?.nome ?? codigo), 0) : null;
}

/** Sessão 37: área e cargo do cadastro; ausentes ficam undefined (mantêm os atuais). */
function lerAreaECargo(body: any): { codigoArea?: string; codigoCargo?: string } {
    const codigo = (valor: unknown) => (valor === undefined || valor === null || valor === "" ? undefined : String(valor));
    return { codigoArea: codigo(body?.codigoArea), codigoCargo: codigo(body?.codigoCargo) };
}

/** Campos do perfil presentes no corpo; ausentes ficam undefined (não alteram). */
function lerPerfil(body: any): EntradaPerfilPessoa {
    const texto = (campo: string) => (body[campo] === undefined ? undefined : body[campo]);
    return {
        nomeExibicao: texto("nomeExibicao"),
        telefone: texto("telefone"),
        linkedinUrl: texto("linkedinUrl"),
        githubUrl: texto("githubUrl"),
        curso: texto("curso"),
        emailPessoal: texto("emailPessoal"),
        ingresso: texto("ingresso"),
        dataEntrada: body.dataEntrada === undefined ? undefined : lerData(body.dataEntrada, "dataEntrada"),
        nascimento: body.nascimento === undefined ? undefined : lerData(body.nascimento, "nascimento"),
        fimTrainee: body.fimTrainee === undefined ? undefined : lerData(body.fimTrainee, "fimTrainee"),
        bio: texto("bio"),
    };
}

/**
 * Teste de invasão de 18/12/2026: o motivo da saída só vai para quem cuida do cadastro de pessoas (`pessoas.gerir`).
 * O `toJSON` da pessoa não o traz; as rotas de pessoas passam a resposta por aqui.
 */
function comMotivoSaida<T extends object>(quem: UsuarioAutenticado | undefined | null, usuario: Usuario, resposta: T) {
    return temPermissao(quem, Permissao.PESSOAS_GERIR) ? { ...resposta, motivoSaida: usuario.motivoSaida } : resposta;
}

/** O valor por hora das senioridades é da precificação: só para quem simula preços ou cuida das configurações. */
function veValorHora(quem: UsuarioAutenticado | undefined | null): boolean {
    return [Permissao.PRECIFICACAO_SIMULAR, Permissao.CONFIG_PRECIFICACAO, Permissao.CONFIG_ESTRUTURA].some((p) => temPermissao(quem, p));
}

/** Rotas de sessão (RF-001) e de pessoas (RF-010 a RF-016). */
export default class UsuarioRoutes implements ModelRoutes {
    constructor(
        readonly http: Http,
        private readonly repositoryFactory: RepositoryFactoryInterface,
    ) {}

    /** A pessoa com as áreas atuais, como as rotas a devolvem. */
    private async responderPessoa(usuario: Usuario): Promise<Usuario> {
        return comAreasAtuais(this.repositoryFactory, usuario);
    }

    /**
     * Sessão 34a: a pessoa para quem gere o cadastro dela (ou para ela mesma), com a data de nascimento.
     * Só depois de `exigirGerir` ou de conferir que é a própria pessoa; os demais recebem `responderPessoa`.
     */
    private async responderComNascimento(usuario: Usuario) {
        return (await this.responderPessoa(usuario)).comNascimento();
    }

    /**
     * A pessoa como `quem` pode vê-la: com o nascimento só para ela mesma e para quem gere o cadastro dela, e com o
     * motivo da saída só para a gestão de pessoas.
     */
    private async responderPara(quem: UsuarioAutenticado, usuario: Usuario) {
        const veNascimento = quem.codigo === usuario.codigo || podeGerirPessoa(quem, await this.alvoNaHierarquia(usuario));
        const pessoa = await this.responderPessoa(usuario);
        return comMotivoSaida(quem, usuario, veNascimento ? pessoa.comNascimento() : pessoa.toJSON());
    }

    /** A própria pessoa (login, retomar, link de senha, /auth/me, perfil): com `pendenciasPerfil` para a tela bloquear. */
    private async responderEu(usuario: Usuario) {
        return { ...(await this.responderComNascimento(usuario)), pendenciasPerfil: pendenciasPerfil(usuario) };
    }

    private async comPendencias<T extends { usuario: Usuario }>(sessao: T) {
        return { ...sessao, usuario: await this.responderEu(sessao.usuario) };
    }

    /** A pessoa como a hierarquia a vê (sessão 31a): a posição do cargo atual ou, sem cargo aberto, do último. */
    private async alvoNaHierarquia(alvo: Usuario): Promise<AlvoDaHierarquia> {
        return alvoNaHierarquia(this.repositoryFactory, alvo);
    }

    /** Posição de cada pessoa na hierarquia, numa leitura só (ver posicaoNaHierarquia.ts). */
    private async posicoesDosCargos(codigos: string[]): Promise<Map<string, { posicao: number }>> {
        return posicoesDosCargos(this.repositoryFactory, codigos);
    }

    /** `pessoas.gerir` e a pessoa abaixo do seu cargo; devolve quem gere. */
    private async exigirGerir(usuario: UsuarioAutenticado | undefined, alvo: Usuario): Promise<UsuarioAutenticado> {
        return exigirGerirPessoa(usuario, await this.alvoNaHierarquia(alvo));
    }

    private async buscarAlvo(codigo: string) {
        const alvo = await this.repositoryFactory.criarUsuarioRepository().buscarPorCodigo(codigo);
        if (!alvo) throw new ErroNaoEncontrado("Usuário não encontrado.");
        return alvo;
    }

    init(): void {
        const f = this.repositoryFactory;

        // Sessão. Não há cadastro público: contas são criadas por diretores e gerentes.
        // Os limites ficam aqui (um por servidor), porque o caso de uso é criado a cada requisição.
        const limitesLogin = criarLimitesLogin();
        // "Manter conectado": o cookie guarda só o lembrete; todo login certo troca ou apaga o cookie
        // (uma conta lembrada por navegador). O lembrete nunca vai no corpo.
        this.http.route("post", "/auth/login", false, async (_p: any, body: any, _q: any, contexto: ContextoRequisicao) => {
            const { lembrete, ...sessao } = await new LoginUsuario(f, limitesLogin).execute(
                { email: body?.email, senha: body?.senha, manterConectado: body?.manterConectado === true },
                contexto?.ip,
                contexto?.cookies?.[NOME_COOKIE_LEMBRETE],
            );
            return new RespostaComCookies(await this.comPendencias(sessao), [
                lembrete ? cookieLembrete(lembrete.token, lembrete.expiraEm) : apagarCookieLembrete(),
            ]);
        });

        // Aba sem sessão troca o lembrete do cookie por uma sessão própria e um cookie novo (mesmo prazo).
        // Falha responde 401 e apaga o cookie.
        this.http.route("post", "/auth/retomar", false, async (_p: any, _b: any, _q: any, contexto: ContextoRequisicao) => {
            try {
                const { sessao, lembrete } = await new RetomarSessao(f).execute(contexto?.cookies?.[NOME_COOKIE_LEMBRETE]);
                return new RespostaComCookies(await this.comPendencias(sessao), [cookieLembrete(lembrete.token, lembrete.expiraEm)]);
            } catch (erro) {
                if (!(erro instanceof ErroAplicacao)) throw erro;
                return new RespostaComCookies({ message: erro.message, codigo: erro.codigo }, [apagarCookieLembrete()], erro.codigoHttp);
            }
        });

        // Links de senha (convite e redefinição): rotas públicas; o token só vale uma vez.
        const limitePedidos = criarLimitePedidosSenha();
        const limiteLinks = new LimiteTentativas(20, 15 * 60 * 1000);
        this.http.route("post", "/auth/esqueci-senha", false, async (_p: any, body: any, _q: any, contexto: ContextoRequisicao) => {
            await new PedirRedefinicaoSenha(f, limitePedidos).execute(body?.email, contexto?.ip);
            return { message: "Se o e-mail estiver cadastrado, você vai receber um link em instantes." };
        });

        this.http.route("get", "/auth/link-senha/:token", false, async (params: any) => new GerirLinkSenha(f).consultar(params.token));

        this.http.route("post", "/auth/link-senha/:token", false, async (params: any, body: any, _q: any, contexto: ContextoRequisicao) => {
            const ip = contexto?.ip ?? "desconhecido";
            const espera = limiteLinks.segundosBloqueado(ip);
            if (espera > 0) {
                const minutos = Math.ceil(espera / 60);
                throw new ErroMuitasTentativas(
                    `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`,
                    espera,
                );
            }
            try {
                // Usar o link revoga todas as sessões da pessoa: o cookie de lembrete sai junto.
                const sessao = await new GerirLinkSenha(f).usar(params.token, body?.senha, body?.confirmacao);
                // Quem ficou barrado pelo limite por conta (alguém errando a senha dela) volta a entrar por aqui.
                limitesLogin.porConta.limpar(sessao.usuario.email.trim().toLowerCase());
                return new RespostaComCookies(await this.comPendencias(sessao), [apagarCookieLembrete()]);
            } catch (erro) {
                if (erro instanceof ErroValidacao) limiteLinks.registrarFalha(ip);
                throw erro;
            }
        });

        this.http.route("post", "/auth/refresh", false, async (_p: any, body: any) => new RenovarSessao(f).execute(body.refreshToken));

        this.http.route("post", "/auth/logout", false, async (_p: any, body: any, _q: any, contexto: ContextoRequisicao) => {
            await new EncerrarSessao(f).execute(body?.refreshToken, contexto?.cookies?.[NOME_COOKIE_LEMBRETE]);
            return new RespostaComCookies({ message: "Sessão encerrada." }, [apagarCookieLembrete()]);
        });

        this.http.route("get", "/auth/me", true, async (_p: any, body: any) =>
            this.responderEu(await this.buscarAlvo(exigirAutenticado(body.user).codigo)),
        );

        // Teste de invasão de 18/12/2026: a senha atual errada não tinha limite; quem pegasse uma sessão aberta
        // podia testar senhas à vontade. 5 erros em 15 min por pessoa, como no login.
        const limiteSenhaAtual = new LimiteTentativas(5, 15 * 60 * 1000);
        this.http.route("put", "/auth/senha", true, async (_p: any, body: any, _q: any, contexto: ContextoRequisicao) => {
            const codigoUsuario = exigirAutenticado(body.user).codigo;
            const espera = limiteSenhaAtual.segundosBloqueado(codigoUsuario);
            if (espera > 0) {
                const minutos = Math.ceil(espera / 60);
                throw new ErroMuitasTentativas(
                    `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`,
                    espera,
                );
            }
            // A tentativa conta antes de conferir a senha (a conferência demora e uma rajada simultânea passava
            // inteira pelo limite); o que não era senha atual errada é desfeito.
            limiteSenhaAtual.registrarFalha(codigoUsuario);
            let nova;
            try {
                nova = await new AlterarSenha(f).execute(
                    { codigoUsuario, senhaAtual: body.senhaAtual, novaSenha: body.novaSenha },
                    contexto?.cookies?.[NOME_COOKIE_LEMBRETE],
                );
            } catch (erro) {
                if (!(erro instanceof ErroAplicacao && erro.codigo === "SENHA_ATUAL_INCORRETA"))
                    limiteSenhaAtual.desfazerFalha(codigoUsuario);
                throw erro;
            }
            limiteSenhaAtual.limpar(codigoUsuario);
            // Todas as sessões caem na hora, inclusive os tokens de acesso. Esta aba segue com a sessão nova do corpo
            // (sem os dados da pessoa, que a tela já tem); o "Manter conectado" deste navegador é refeito. O cookie só
            // muda se era desta pessoa: o de outra, que entrou noutra aba, fica como está.
            const { sessao, lembrete, cookieEraDaPessoa } = nova;
            return new RespostaComCookies(
                {
                    message: "Senha alterada. Entre novamente nos outros dispositivos.",
                    token: sessao.token,
                    refreshToken: sessao.refreshToken,
                    refreshTokenExpiraEm: sessao.refreshTokenExpiraEm,
                },
                cookieEraDaPessoa ? [lembrete ? cookieLembrete(lembrete.token, lembrete.expiraEm) : apagarCookieLembrete()] : [],
            );
        });

        // A própria pessoa edita os dados de contato, a apresentação e a data de entrada na EJ (25/11);
        // o resto (inclusive os períodos de área e cargo) é com a gestão.
        this.http.route("put", "/auth/perfil", true, async (_p: any, body: any) => {
            const eu = exigirAutenticado(body.user);
            const { nomeExibicao, telefone, linkedinUrl, githubUrl, curso, emailPessoal, ingresso, dataEntrada, bio, nascimento } =
                lerPerfil(body);
            const editado = await new EditarUsuario(f).execute(
                {
                    codigo: eu.codigo,
                    nomeExibicao,
                    telefone,
                    linkedinUrl,
                    githubUrl,
                    curso,
                    emailPessoal,
                    ingresso,
                    dataEntrada,
                    bio,
                    nascimento,
                    avisosEmail: body.avisosEmail,
                },
                { autoEdicao: true },
            );
            return this.responderEu(editado);
        });

        // Foto de perfil: JPEG, PNG ou WebP já recortado no navegador (até 300 KB); o servidor
        // regrava em WebP 256x256. A leitura é pública:
        // o nome do arquivo é um UUID, e a tela precisa dela em <img>, que não manda o token.
        this.http.route(
            "put",
            "/auth/foto",
            true,
            async (_p: any, body: any) => new GerirFotoPerfil(f).trocar(exigirAutenticado(body.user).codigo, body.arquivo.conteudo),
            {
                arquivo: {
                    limiteBytes: TAMANHO_MAXIMO_FOTO,
                    mensagemLimite: MENSAGENS_DE_ERRO.FOTO.GRANDE_DEMAIS,
                    codigoLimite: "FOTO_GRANDE_DEMAIS",
                },
            },
        );

        this.http.route("delete", "/auth/foto", true, async (_p: any, body: any) => {
            await new GerirFotoPerfil(f).remover(exigirAutenticado(body.user).codigo);
            return new RespostaSemConteudo();
        });

        this.http.route("get", "/fotos/:arquivo", false, async (params: any) => {
            const aberta = await f.criarArmazenamentoFotos().abrir(String(params.arquivo));
            if (!aberta) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.FOTO.NAO_ENCONTRADA);
            return new RespostaArquivo(params.arquivo, "image/webp", aberta.fluxo, aberta.tamanho, { publica: true });
        });

        // Pessoas: todos os autenticados consultam; só gestores alteram (matriz de permissões).
        this.http.route("get", "/usuarios", true, async (_p: any, body: any, query: any) => {
            const pessoas = await new ListarUsuarios(f).execute({
                status: lerLista(query?.status).map((s) => lerStatusPessoa(s)!),
                codigoArea: query?.codigoArea || undefined,
                busca: query?.busca || undefined,
            });
            // Sessão 31a: a tela obedece a `podeGerir` (pessoas.gerir e a pessoa abaixo do cargo de quem olha).
            const posicoes = await this.posicoesDosCargos(pessoas.map((p) => p.codigo));
            return pessoas.map((p) => {
                const podeGerir = podeGerirPessoa(body.user, { codigo: p.codigo, cargo: posicoes.get(p.codigo) ?? null });
                // Sessão 34a: a data de nascimento só para quem gere o cadastro e para a própria pessoa.
                const veNascimento = podeGerir || body.user?.codigo === p.codigo;
                return { ...comMotivoSaida(body.user, p, veNascimento ? p.comNascimento() : p.toJSON()), podeGerir };
            });
        });

        this.http.route("get", "/usuarios/:codigo", true, async (params: any, body: any) =>
            this.responderPara(exigirAutenticado(body.user), await this.buscarAlvo(params.codigo)),
        );

        this.http.route("get", "/usuarios/:codigo/perfil", true, async (params: any, body: any) => {
            const eu = exigirAutenticado(body.user);
            const perfil = await new ObterPerfilPessoa(f).execute(params.codigo, eu);
            const podeGerir = podeGerirPessoa(eu, await this.alvoNaHierarquia(perfil.usuario));
            // Sessão 34a: todos veem o aniversário (mês e dia); a data inteira, só a própria pessoa e quem gere o cadastro.
            const veNascimento = podeGerir || eu.codigo === perfil.usuario.codigo;
            const usuario = {
                ...comMotivoSaida(eu, perfil.usuario, veNascimento ? perfil.usuario.comNascimento() : perfil.usuario.toJSON()),
                aniversario: perfil.usuario.aniversario,
            };
            return { ...perfil, usuario, podeGerir };
        });

        this.http.route("get", "/senioridades", true, async (_p: any, body: any) => {
            const senioridades = await f.criarSenioridadeRepository().listar();
            return veValorHora(body.user) ? senioridades.map((s) => s.comValorHora()) : senioridades;
        });

        this.http.route("post", "/usuarios", true, async (_p: any, body: any) => {
            // Sessão 37: o convite já leva área e cargo (a tela sugere Projetos e Assessor); só cargos abaixo do seu.
            const gestor = exigirPermissao(body.user, Permissao.PESSOAS_GERIR, MENSAGENS_DE_ERRO.HIERARQUIA.SEM_GERIR_PESSOAS);
            const { codigoArea, codigoCargo } = lerAreaECargo(body);
            if (!codigoArea) throw new ErroValidacao(MENSAGENS_DE_ERRO.PERIODO.AREA_OBRIGATORIA, "AREA_OBRIGATORIA");
            if (!codigoCargo) throw new ErroValidacao(MENSAGENS_DE_ERRO.PERIODO.CARGO_OBRIGATORIO, "CARGO_OBRIGATORIO");
            const criado = await new CriarUsuario(f).execute(
                {
                    nome: body.nome,
                    email: body.email,
                    senioridade: lerSenioridade(body),
                    status: lerStatusPessoa(body.status),
                    ...lerPerfil(body),
                    codigoArea,
                    codigoCargo,
                },
                gestor,
            );
            return { ...(await this.responderComNascimento(criado.usuario)), conviteEnviado: criado.conviteEnviado };
        });

        // Reenvia o convite (quem ainda não definiu senha) ou manda link de redefinição. A gestão nunca vê a senha nem o link.
        this.http.route("post", "/usuarios/:codigo/link-senha", true, async (params: any, body: any) => {
            const alvo = await this.buscarAlvo(params.codigo);
            await this.exigirGerir(body.user, alvo);
            if (!alvo.ativo) throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.PESSOA_SEM_ACESSO, "PESSOA_SEM_ACESSO");
            const tipo = alvo.convitePendente ? "convite" : "redefinir";
            return { enviado: await new GerirLinkSenha(f).emitir(alvo, tipo), tipo };
        });

        this.http.route("put", "/usuarios/:codigo", true, async (params: any, body: any) => {
            const alvo = await this.buscarAlvo(params.codigo);
            const gestor = await this.exigirGerir(body.user, alvo);
            const editado = await new EditarUsuario(f).execute(
                {
                    codigo: alvo.codigo,
                    nome: body.nome ?? alvo.nome,
                    email: body.email ?? alvo.email,
                    senioridade: lerSenioridade(body),
                    ...lerPerfil(body),
                    ...lerAreaECargo(body),
                },
                { gestor },
            );
            return this.responderComNascimento(editado);
        });

        this.http.route("patch", "/usuarios/:codigo/status", true, async (params: any, body: any) => {
            const alvo = await this.buscarAlvo(params.codigo);
            const gestor = await this.exigirGerir(body.user, alvo);
            if (gestor.codigo === alvo.codigo) throw new ErroProibido("Você não pode alterar o próprio status.");
            const resultado = await new AlterarStatusPessoa(f).execute(
                {
                    codigo: alvo.codigo,
                    status: lerStatusPessoa(body.status)!,
                    dataSaida: lerData(body.dataSaida, "dataSaida"),
                    motivoSaida: body.motivoSaida,
                    encerrarParticipacoes: body.encerrarParticipacoes !== false,
                    ...lerAreaECargo(body),
                },
                gestor,
            );
            // Trainee que vira Ativo continua na área; quem volta à EJ ganha área e cargo (sessão 37).
            return {
                ...resultado,
                usuario: comMotivoSaida(body.user, resultado.usuario, await this.responderComNascimento(resultado.usuario)),
            };
        });

        // Compatibilidade: DELETE não exclui, só muda o status para Inativo (ADR-006).
        this.http.route("delete", "/usuarios/:codigo", true, async (params: any, body: any) => {
            const alvo = await this.buscarAlvo(params.codigo);
            const gestor = await this.exigirGerir(body.user, alvo);
            if (gestor.codigo === alvo.codigo) throw new ErroProibido("Você não pode inativar a própria conta.");
            await new AlterarStatusPessoa(f).execute({ codigo: alvo.codigo, status: StatusPessoa.INATIVO, motivoSaida: body.motivoSaida });
            return { message: "Pessoa inativada. O histórico foi preservado." };
        });
    }
}
