export default interface RotinaExecucaoRepositoryInterface {
    /** Dia (sem horário) da última execução, ou null se nunca rodou. */
    ultimoDia(nome: string): Promise<Date | null>;
    registrar(nome: string, dia: Date): Promise<void>;
}
