import PausaKonvex from "../../../domain/entity/PausaKonvex";
import PausaRepositoryInterface from "../../../domain/interfaces/PausaRepositoryInterface";

export function ordenarPausas(pausas: PausaKonvex[]): PausaKonvex[] {
    return [...pausas].sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.nome.localeCompare(b.nome));
}

export default class PausaRepositoryMemory implements PausaRepositoryInterface {
    private pausas: PausaKonvex[] = [];

    async listar(): Promise<PausaKonvex[]> {
        return ordenarPausas(this.pausas);
    }

    async substituir(pausas: PausaKonvex[]): Promise<void> {
        this.pausas = [...pausas];
    }
}
