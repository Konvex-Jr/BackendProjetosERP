import ConfigAvisosRepositoryInterface, { ConfigAvisos } from "../../../domain/interfaces/ConfigAvisosRepositoryInterface";

export default class ConfigAvisosRepositoryMemory implements ConfigAvisosRepositoryInterface {
    private config: ConfigAvisos = { limiteSobrecarga: 8 };

    async obter(): Promise<ConfigAvisos> {
        return { ...this.config };
    }

    async salvar(config: ConfigAvisos): Promise<void> {
        this.config = { ...config };
    }
}
