import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import RespostaSemConteudo from "../RespostaSemConteudo";
import GerirAjuda from "../../../useCases/ajuda/GerirAjuda";
import { exigirAutenticado } from "../../../shared/seguranca/permissoes";

/** Sessão 29b: ajuda do Dash (o que cada pessoa já viu). De todo logado; sem permissão no catálogo. */
export default class AjudaRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/ajuda/vistas", true, async (_params: any, body: any) =>
            new GerirAjuda(this.factory).vistas(exigirAutenticado(body?.user).codigo),
        );

        this.http.route("post", "/ajuda/vistas", true, async (_params: any, body: any) => {
            await new GerirAjuda(this.factory).marcar(exigirAutenticado(body?.user).codigo, body?.chave);
            return new RespostaSemConteudo();
        });

        this.http.route("delete", "/ajuda/vistas", true, async (_params: any, body: any) => {
            await new GerirAjuda(this.factory).limpar(exigirAutenticado(body?.user).codigo);
            return new RespostaSemConteudo();
        });
    }
}
