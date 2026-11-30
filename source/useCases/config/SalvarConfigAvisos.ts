import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ConfigAvisos } from "../../domain/interfaces/ConfigAvisosRepositoryInterface";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { exigirAutenticado, exigirPermissao, Permissao, temPermissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

export const SEM_PERMISSAO_VER_AVISOS = "Você não tem permissão para ver a configuração dos avisos.";
export const SEM_PERMISSAO_CONFIG_AVISOS = "Você não tem permissão para configurar os avisos.";

/** Lê (gestão ou quem configura a estrutura, que precisa ver o valor na aba) e grava (quem configura a estrutura). */
export default class SalvarConfigAvisos {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async obter(quem: UsuarioAutenticado | undefined | null): Promise<ConfigAvisos> {
        const autenticado = exigirAutenticado(quem);
        if (!temPermissao(autenticado, Permissao.GESTAO_VISOES) && !temPermissao(autenticado, Permissao.CONFIG_ESTRUTURA)) {
            throw new ErroProibido(SEM_PERMISSAO_VER_AVISOS);
        }
        return this.factory.criarConfigAvisosRepository().obter();
    }

    async execute(input: { limiteSobrecarga: unknown; quem: UsuarioAutenticado | undefined | null }): Promise<ConfigAvisos> {
        exigirPermissao(input.quem, Permissao.CONFIG_ESTRUTURA, SEM_PERMISSAO_CONFIG_AVISOS);
        const v = input.limiteSobrecarga;
        if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 99) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.AVISOS.LIMITE_SOBRECARGA_INVALIDO, "LIMITE_SOBRECARGA_INVALIDO");
        }
        const config = { limiteSobrecarga: v };
        await this.factory.criarConfigAvisosRepository().salvar(config);
        return config;
    }
}
