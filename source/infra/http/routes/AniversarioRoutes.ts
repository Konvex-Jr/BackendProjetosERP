import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import RespostaSemConteudo from "../RespostaSemConteudo";
import Aniversariantes from "../../../useCases/pessoas/Aniversariantes";
import { exigirAutenticado } from "../../../shared/seguranca/permissoes";

/** Sessão 34a: aniversariantes do dia e "já vi os parabéns hoje". De todo logado; sem permissão no catálogo. */
export default class AniversarioRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/aniversariantes/hoje", true, async (_params: any, body: any) =>
            new Aniversariantes(this.factory).hoje(exigirAutenticado(body?.user).codigo),
        );

        this.http.route("post", "/aniversariantes/visto", true, async (_params: any, body: any) => {
            await new Aniversariantes(this.factory).marcarVisto(exigirAutenticado(body?.user).codigo, body?.dia);
            return new RespostaSemConteudo();
        });
    }
}
