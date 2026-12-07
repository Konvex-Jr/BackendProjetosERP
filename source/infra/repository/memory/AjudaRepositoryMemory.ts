import AjudaRepositoryInterface from "../../../domain/interfaces/AjudaRepositoryInterface";

export default class AjudaRepositoryMemory implements AjudaRepositoryInterface {
    private readonly vistas = new Map<string, Set<string>>();

    async listarVistas(usuario: string): Promise<string[]> {
        return [...(this.vistas.get(usuario) ?? [])].sort();
    }

    async marcarVista(usuario: string, chave: string): Promise<void> {
        const conjunto = this.vistas.get(usuario) ?? new Set<string>();
        conjunto.add(chave);
        this.vistas.set(usuario, conjunto);
    }

    async limparVistas(usuario: string): Promise<void> {
        this.vistas.delete(usuario);
    }
}
