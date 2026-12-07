import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

/** Mesmo padrão do CHECK da migração 041. */
const CHAVE = /^[a-z0-9:-]{1,60}$/;

/**
 * Sessão 29b: ajuda do Dash. Guarda por pessoa o que ela já viu (boas-vindas, passeio de cada tela,
 * passeios desligados), para valer em qualquer aparelho. De todo logado; cada um só mexe nas suas.
 */
export default class GerirAjuda {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async vistas(usuario: string): Promise<{ vistas: string[] }> {
        return { vistas: await this.factory.criarAjudaRepository().listarVistas(usuario) };
    }

    async marcar(usuario: string, chave: unknown): Promise<void> {
        if (typeof chave !== "string" || !CHAVE.test(chave)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.AJUDA.CHAVE_INVALIDA, "AJUDA_CHAVE_INVALIDA");
        }
        await this.factory.criarAjudaRepository().marcarVista(usuario, chave);
    }

    async limpar(usuario: string): Promise<void> {
        await this.factory.criarAjudaRepository().limparVistas(usuario);
    }
}
