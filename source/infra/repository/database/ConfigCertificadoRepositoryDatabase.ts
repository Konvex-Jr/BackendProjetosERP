import ConfigCertificadoRepositoryInterface, { ConfigCertificado } from "../../../domain/interfaces/ConfigCertificadoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Professor orientador do certificado (linha única, id = 1) no PostgreSQL. */
export default class ConfigCertificadoRepositoryDatabase implements ConfigCertificadoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async obter(): Promise<ConfigCertificado> {
        const linhas = await this.conexao.consultar("SELECT orientador_nome, orientador_email FROM config_certificado WHERE id = 1");
        return { orientadorNome: linhas[0]?.orientador_nome ?? "", orientadorEmail: linhas[0]?.orientador_email ?? "" };
    }

    async salvar(config: ConfigCertificado): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO config_certificado (id, orientador_nome, orientador_email) VALUES (1, $1, $2)
             ON CONFLICT (id) DO UPDATE SET orientador_nome = EXCLUDED.orientador_nome, orientador_email = EXCLUDED.orientador_email`,
            [config.orientadorNome, config.orientadorEmail],
        );
    }
}
