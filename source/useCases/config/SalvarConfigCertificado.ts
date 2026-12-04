import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ConfigCertificado } from "../../domain/interfaces/ConfigCertificadoRepositoryInterface";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirPermissao, Permissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const MSG = MENSAGENS_DE_ERRO.CERTIFICADO;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Professor orientador que assina os certificados (sessão 36). Ler e gravar: quem configura a estrutura. */
export default class SalvarConfigCertificado {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async obter(quem: UsuarioAutenticado | undefined | null): Promise<ConfigCertificado> {
        exigirPermissao(quem, Permissao.CONFIG_ESTRUTURA, MSG.SEM_PERMISSAO_CONFIG);
        return this.factory.criarConfigCertificadoRepository().obter();
    }

    async execute(input: { orientadorNome: unknown; orientadorEmail: unknown; quem: UsuarioAutenticado | undefined | null }) {
        exigirPermissao(input.quem, Permissao.CONFIG_ESTRUTURA, MSG.SEM_PERMISSAO_CONFIG);
        const nome = typeof input.orientadorNome === "string" ? input.orientadorNome.trim() : null;
        if (!nome || nome.length > 120) throw new ErroValidacao(MSG.NOME_INVALIDO, "NOME_CERTIFICADO_INVALIDO");
        const email = typeof input.orientadorEmail === "string" ? input.orientadorEmail.trim().toLowerCase() : "";
        if (!EMAIL.test(email) || email.length > 200) throw new ErroValidacao(MSG.EMAIL_INVALIDO, "EMAIL_ORIENTADOR_INVALIDO");
        const config: ConfigCertificado = { orientadorNome: nome, orientadorEmail: email };
        await this.factory.criarConfigCertificadoRepository().salvar(config);
        return config;
    }
}
