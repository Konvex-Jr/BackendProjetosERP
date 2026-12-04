import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ConfigCertificado } from "../../domain/interfaces/ConfigCertificadoRepositoryInterface";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirPermissao, Permissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const MSG = MENSAGENS_DE_ERRO.CERTIFICADO;
export const NOME_CERTIFICADO_MAX = 120;

function lerNome(valor: unknown, campo: string): string {
    if (typeof valor !== "string" || valor.trim().length > NOME_CERTIFICADO_MAX) {
        throw new ErroValidacao(MSG.NOME_INVALIDO(campo), "NOME_CERTIFICADO_INVALIDO");
    }
    return valor.trim();
}

/** Nomes do presidente e do professor orientador no certificado (sessão 36). Ler e gravar: quem configura a estrutura. */
export default class SalvarConfigCertificado {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async obter(quem: UsuarioAutenticado | undefined | null): Promise<ConfigCertificado> {
        exigirPermissao(quem, Permissao.CONFIG_ESTRUTURA, MSG.SEM_PERMISSAO_CONFIG);
        return this.factory.criarConfigCertificadoRepository().obter();
    }

    async execute(input: { presidenteNome: unknown; orientadorNome: unknown; quem: UsuarioAutenticado | undefined | null }) {
        exigirPermissao(input.quem, Permissao.CONFIG_ESTRUTURA, MSG.SEM_PERMISSAO_CONFIG);
        const config: ConfigCertificado = {
            presidenteNome: lerNome(input.presidenteNome, "presidenteNome"),
            orientadorNome: lerNome(input.orientadorNome, "orientadorNome"),
        };
        await this.factory.criarConfigCertificadoRepository().salvar(config);
        return config;
    }
}
