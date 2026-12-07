import Sugestao from "../../../domain/entity/Sugestao";
import SugestaoRepositoryInterface from "../../../domain/interfaces/SugestaoRepositoryInterface";

export default class SugestaoRepositoryMemory implements SugestaoRepositoryInterface {
    private readonly sugestoes: Sugestao[] = [];

    async criar(sugestao: Sugestao): Promise<void> {
        this.sugestoes.push(sugestao);
    }

    async listar(): Promise<Sugestao[]> {
        // Estável: duas no mesmo milissegundo ficam na ordem inversa da criação.
        return this.sugestoes
            .map((s, i) => ({ s, i }))
            .sort((a, b) => b.s.criadaEm.getTime() - a.s.criadaEm.getTime() || b.i - a.i)
            .map(({ s }) => s);
    }

    async contarDesde(usuario: string, desde: Date): Promise<number> {
        return this.sugestoes.filter((s) => s.usuarioCodigo === usuario && s.criadaEm >= desde).length;
    }
}
