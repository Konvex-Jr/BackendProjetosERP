import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import ConsultarRelatorios, {
    lerAgrupar,
    lerAno,
    lerClasse,
    lerIntervalo,
    lerMedida,
} from "../../../useCases/relatorios/ConsultarRelatorios";
import { exigirAutenticado } from "../../../shared/seguranca/permissoes";

/** Relatórios da gestão (sessão 35a): contribuição, alocação e resumo, recortados pela alçada (relatorios.*). */
export default class RelatoriosRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/relatorios/contribuicao", true, async (_params: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            return new ConsultarRelatorios(this.factory).contribuicao(
                usuario,
                lerIntervalo(query?.de, query?.ate),
                lerClasse(query?.classe),
            );
        });

        this.http.route("get", "/relatorios/alocacao", true, async (_params: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            return new ConsultarRelatorios(this.factory).alocacao(usuario, lerAno(query?.ano), lerMedida(query?.medida));
        });

        this.http.route("get", "/relatorios/resumo", true, async (_params: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            return new ConsultarRelatorios(this.factory).resumo(
                usuario,
                lerIntervalo(query?.de, query?.ate),
                lerAgrupar(query?.agrupar),
                lerClasse(query?.classe),
            );
        });
    }
}
