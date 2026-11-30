export interface ConfigAvisos {
    /** Porcentagem de ocupação a partir da qual avisa sobrecarga. */
    limiteSobrecarga: number;
}

export default interface ConfigAvisosRepositoryInterface {
    obter(): Promise<ConfigAvisos>;
    salvar(config: ConfigAvisos): Promise<void>;
}
