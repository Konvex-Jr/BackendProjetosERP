import ConfigCertificadoRepositoryInterface, { ConfigCertificado } from "../../../domain/interfaces/ConfigCertificadoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Nomes do certificado (linha única, id = 1) no PostgreSQL. */
export default class ConfigCertificadoRepositoryDatabase implements ConfigCertificadoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async obter(): Promise<ConfigCertificado> {
        const linhas = await this.conexao.consultar("SELECT presidente_nome, orientador_nome FROM config_certificado WHERE id = 1");
        return { presidenteNome: linhas[0]?.presidente_nome ?? "", orientadorNome: linhas[0]?.orientador_nome ?? "" };
    }

    async salvar(config: ConfigCertificado): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO config_certificado (id, presidente_nome, orientador_nome) VALUES (1, $1, $2)
             ON CONFLICT (id) DO UPDATE SET presidente_nome = EXCLUDED.presidente_nome, orientador_nome = EXCLUDED.orientador_nome`,
            [config.presidenteNome, config.orientadorNome],
        );
    }
}
