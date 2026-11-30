export interface ConfigAvisos {
    /** Número de tarefas abertas acima do qual avisa sobrecarga. */
    limiteSobrecarga: number;
}

export default interface ConfigAvisosRepositoryInterface {
    obter(): Promise<ConfigAvisos>;
    salvar(config: ConfigAvisos): Promise<void>;
}
