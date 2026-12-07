import Sugestao from "../entity/Sugestao";

export default interface SugestaoRepositoryInterface {
    criar(sugestao: Sugestao): Promise<void>;
    /** A mais nova primeiro. */
    listar(): Promise<Sugestao[]>;
    /** Quantas a pessoa mandou a partir de `desde` (inclusive). */
    contarDesde(usuario: string, desde: Date): Promise<number>;
}
