import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import RespostaSemConteudo from "../RespostaSemConteudo";
import RespostaRedirecionamento from "../RespostaRedirecionamento";
import GerirGoogle, { destinoDoRetorno } from "../../../useCases/google/GerirGoogle";
import { exigirAutenticado } from "../../../shared/seguranca/permissoes";

/** Sessão 34b: conta Google de quem está logado (desenho 5.4). De todo logado; sem permissão no catálogo. */
export default class GoogleRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/google/situacao", true, async (_params: any, body: any) =>
            new GerirGoogle(this.factory).situacao(exigirAutenticado(body?.user)),
        );

        this.http.route("post", "/google/conectar", true, async (_params: any, body: any) =>
            new GerirGoogle(this.factory).conectar(exigirAutenticado(body?.user)),
        );

        // Pública: é o navegador, vindo do Google, que chama. Responde sempre com redirecionamento para o perfil,
        // aconteça o que acontecer (nunca JSON nem página de erro).
        this.http.route("get", "/google/retorno", false, async (_params: any, _body: any, query: any) => {
            try {
                return new RespostaRedirecionamento(await new GerirGoogle(this.factory).retorno(query ?? {}));
            } catch {
                return new RespostaRedirecionamento(destinoDoRetorno("falhou"));
            }
        });

        this.http.route("delete", "/google/conexao", true, async (_params: any, body: any) => {
            await new GerirGoogle(this.factory).desconectar(exigirAutenticado(body?.user));
            return new RespostaSemConteudo();
        });
    }
}
