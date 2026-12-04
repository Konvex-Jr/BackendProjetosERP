import ConfigCertificadoRepositoryInterface, { ConfigCertificado } from "../../../domain/interfaces/ConfigCertificadoRepositoryInterface";

export default class ConfigCertificadoRepositoryMemory implements ConfigCertificadoRepositoryInterface {
    private config: ConfigCertificado = { orientadorNome: "", orientadorEmail: "" };

    async obter(): Promise<ConfigCertificado> {
        return { ...this.config };
    }

    async salvar(config: ConfigCertificado): Promise<void> {
        this.config = { ...config };
    }
}
