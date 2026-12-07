import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Sugestao, {
    SUGESTOES_POR_DIA,
    TELA_SUGESTAO_MAXIMO,
    TEXTO_SUGESTAO_MAXIMO,
    TIPOS_SUGESTAO,
    TipoSugestao,
} from "../../domain/entity/Sugestao";
import { diaDeSaoPaulo } from "../../domain/service/aniversario";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

/** Mesmo padrão do CHECK da migração 041. */
const CHAVE = /^[a-z0-9:-]{1,60}$/;

const invalida = (mensagem: string, codigo: string) => new ErroValidacao(mensagem, codigo);

/**
 * Sessão 29b: ajuda do Dash. Guarda por pessoa o que ela já viu (boas-vindas, passeio de cada tela,
 * passeios desligados), para valer em qualquer aparelho, e recebe a caixa de sugestões. Ver e mandar é de todo
 * logado (cada um só mexe nas suas chaves); ler as sugestões exige `sugestoes.ver`, conferido na rota.
 */
export default class GerirAjuda {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly agora: () => Date = () => new Date(),
    ) {}

    async vistas(usuario: string): Promise<{ vistas: string[] }> {
        return { vistas: await this.factory.criarAjudaRepository().listarVistas(usuario) };
    }

    async marcar(usuario: string, chave: unknown): Promise<void> {
        if (typeof chave !== "string" || !CHAVE.test(chave)) {
            throw invalida(MENSAGENS_DE_ERRO.AJUDA.CHAVE_INVALIDA, "AJUDA_CHAVE_INVALIDA");
        }
        await this.factory.criarAjudaRepository().marcarVista(usuario, chave);
    }

    async limpar(usuario: string): Promise<void> {
        await this.factory.criarAjudaRepository().limparVistas(usuario);
    }

    /** Até `SUGESTOES_POR_DIA` por pessoa no dia de São Paulo (contra clique repetido). */
    async enviarSugestao(usuario: string, entrada: { tipo?: unknown; texto?: unknown; tela?: unknown }): Promise<{ codigo: string }> {
        const { tipo, tela = "" } = entrada ?? {};
        const texto = typeof entrada?.texto === "string" ? entrada.texto.trim() : "";
        const M = MENSAGENS_DE_ERRO.SUGESTAO;
        if (!TIPOS_SUGESTAO.includes(tipo as TipoSugestao)) throw invalida(M.TIPO_INVALIDO, "SUGESTAO_TIPO_INVALIDO");
        if (!texto) throw invalida(M.TEXTO_OBRIGATORIO, "SUGESTAO_TEXTO_OBRIGATORIO");
        if (texto.length > TEXTO_SUGESTAO_MAXIMO) throw invalida(M.TEXTO_LONGO, "SUGESTAO_TEXTO_LONGO");
        if (typeof tela !== "string" || tela.length > TELA_SUGESTAO_MAXIMO) throw invalida(M.TELA_INVALIDA, "SUGESTAO_TELA_INVALIDA");

        // A pessoa fica travada (FOR UPDATE) até gravar: dois envios simultâneos não passam juntos do limite.
        return this.factory.emTransacao(async (tx) => {
            const usuarios = tx.criarUsuarioRepository();
            await usuarios.travar(usuario);
            const autor = await usuarios.buscarPorCodigo(usuario);
            if (!autor) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);
            const agora = this.agora();
            // São Paulo não tem horário de verão desde 2019: o dia começa às 03h00 UTC.
            const inicioDoDia = new Date(`${diaDeSaoPaulo(agora)}T00:00:00-03:00`);
            const repo = tx.criarSugestaoRepository();
            if ((await repo.contarDesde(usuario, inicioDoDia)) >= SUGESTOES_POR_DIA) {
                throw invalida(M.LIMITE_DIARIO, "SUGESTAO_LIMITE_DIARIO");
            }
            const sugestao = new Sugestao(usuario, autor.nome, tipo as TipoSugestao, texto, tela, agora);
            await repo.criar(sugestao);
            return { codigo: sugestao.codigo };
        });
    }

    async listarSugestoes(): Promise<{ sugestoes: Sugestao[] }> {
        return { sugestoes: await this.factory.criarSugestaoRepository().listar() };
    }
}
