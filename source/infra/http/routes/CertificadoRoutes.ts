import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import EmitirCertificado from "../../../useCases/projetos/EmitirCertificado";

/** Certificado por projeto (sessão 36): a própria pessoa lista e gera; o PDF é montado na tela. */
export default class CertificadoRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/certificados", true, async (_params: any, body: any) =>
            new EmitirCertificado(this.factory).listar(body?.user),
        );
        this.http.route("get", "/certificados/projetos/:codigo", true, async (params: any, body: any) =>
            new EmitirCertificado(this.factory).obter(String(params.codigo), body?.user),
        );
    }
}
