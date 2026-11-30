import ConfigAvisosRepositoryInterface, { ConfigAvisos } from "../../../domain/interfaces/ConfigAvisosRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Configuração dos avisos (linha única, id = 1) no PostgreSQL. */
export default class ConfigAvisosRepositoryDatabase implements ConfigAvisosRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async obter(): Promise<ConfigAvisos> {
        const linhas = await this.conexao.consultar("SELECT limite_sobrecarga FROM config_avisos WHERE id = 1");
        return { limiteSobrecarga: linhas[0] ? Number(linhas[0].limite_sobrecarga) : 8 };
    }

    async salvar(config: ConfigAvisos): Promise<void> {
        await this.conexao.consultar(
            `INSERT INTO config_avisos (id, limite_sobrecarga) VALUES (1, $1)
             ON CONFLICT (id) DO UPDATE SET limite_sobrecarga = EXCLUDED.limite_sobrecarga`,
            [config.limiteSobrecarga],
        );
    }
}
