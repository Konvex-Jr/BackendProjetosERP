import PausaKonvex from "../entity/PausaKonvex";

export default interface PausaRepositoryInterface {
    /** Ordenadas por início (e nome). */
    listar(): Promise<PausaKonvex[]>;
    /** Troca a lista inteira. */
    substituir(pausas: PausaKonvex[]): Promise<void>;
}
