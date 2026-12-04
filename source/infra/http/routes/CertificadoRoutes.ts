import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http, { ContextoRequisicao } from "../Http";
import ModelRoutes from "./ModelRoutes";
import GerirCertificados from "../../../useCases/certificados/GerirCertificados";

/**
 * Certificado por projeto com assinatura eletrônica (sessão 36). Presidente: lotes e assinatura com senha.
 * Professor orientador: rotas públicas pelo token do link. Pessoa: os próprios certificados. Validação: pública.
 */
export default class CertificadoRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        const g = () => new GerirCertificados(this.factory);
        const ip = (c?: ContextoRequisicao) => c?.ip ?? null;

        this.http.route("get", "/certificados", true, async (_p: any, body: any) => g().listarMeus(body?.user));
        this.http.route("get", "/certificados/lotes", true, async (_p: any, body: any) => g().listarParaAssinar(body?.user));
        this.http.route("get", "/certificados/lotes/:codigo", true, async (p: any, body: any) =>
            g().obterLote(String(p.codigo), body?.user),
        );
        this.http.route("post", "/certificados/lotes/:codigo/assinar", true, async (p: any, body: any, _q: any, c: ContextoRequisicao) =>
            g().assinarComoPresidente(String(p.codigo), body?.senha, body?.user, ip(c)),
        );
        this.http.route("post", "/certificados/lotes/:codigo/reenviar", true, async (p: any, body: any) =>
            g().reenviar(String(p.codigo), body?.user),
        );
        this.http.route("post", "/certificados/lotes/:codigo/cancelar", true, async (p: any, body: any) =>
            g().cancelar(String(p.codigo), body?.user),
        );
        this.http.route("get", "/certificados/:codigo", true, async (p: any, body: any) =>
            g().obterCertificado(String(p.codigo), body?.user),
        );

        // Públicas: o token do link (professor) e o código de validação (qualquer pessoa).
        this.http.route("get", "/assinatura/:token", false, async (p: any) => g().verLink(p.token));
        this.http.route("post", "/assinatura/:token/codigo", false, async (p: any) => g().pedirCodigo(p.token));
        this.http.route("post", "/assinatura/:token/assinar", false, async (p: any, body: any, _q: any, c: ContextoRequisicao) =>
            g().assinarComoOrientador(p.token, body?.codigo, ip(c)),
        );
        this.http.route("get", "/validacao/:codigo", false, async (p: any) => g().validar(p.codigo));
    }
}
