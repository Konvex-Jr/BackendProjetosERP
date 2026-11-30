import RotinaExecucaoRepositoryInterface from "../../../domain/interfaces/RotinaExecucaoRepositoryInterface";

export default class RotinaExecucaoRepositoryMemory implements RotinaExecucaoRepositoryInterface {
    private dias = new Map<string, Date>();

    async ultimoDia(nome: string): Promise<Date | null> {
        const d = this.dias.get(nome);
        return d ? new Date(d) : null;
    }

    async registrar(nome: string, dia: Date): Promise<void> {
        this.dias.set(nome, new Date(dia));
    }
}
