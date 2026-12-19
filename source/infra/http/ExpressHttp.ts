import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { pipeline } from "stream";
import compression from "compression";
import express from "express";
import swaggerUi from "swagger-ui-express";
import Auth from "./middleware/Auth";
import Http, { OpcoesRota } from "./Http";
import RespostaArquivo from "./RespostaArquivo";
import RespostaSemConteudo from "./RespostaSemConteudo";
import RespostaComCookies from "./RespostaComCookies";
import RespostaRedirecionamento from "./RespostaRedirecionamento";
import { formatarCookie, lerCookies } from "../../shared/seguranca/cookieLembrete";
import HttpMethods from "./HttpMethods";
import { ErroAplicacao } from "../../shared/erros/ErroAplicacao";
import { ErroMuitasTentativas } from "../../shared/erros/ErroMuitasTentativas";

/** Origens autorizadas a chamar a API pelo navegador (CORS_ORIGINS, separadas por vírgula). */
export function origensCors(): string[] {
    const configuradas = process.env.CORS_ORIGINS ?? "http://localhost:5173,http://localhost:4173";
    return configuradas
        .split(",")
        .map((origem) => origem.trim())
        .filter(Boolean);
}

/**
 * Converte exceções em respostas HTTP. Erros da aplicação usam o próprio status; o resto vira
 * 500 com mensagem genérica e o detalhe só no log (nada técnico chega à tela).
 */
export function responderErro(res: any, exception: any): void {
    if (exception instanceof ErroAplicacao) {
        if (exception instanceof ErroMuitasTentativas && exception.esperaSegundos) {
            res.setHeader("Retry-After", String(Math.ceil(exception.esperaSegundos)));
        }
        res.status(exception.codigoHttp).json({ message: exception.message, codigo: exception.codigo });
        return;
    }
    // Erros do driver `pg` trazem o campo `severity`; é assim que são reconhecidos.
    if (exception && typeof exception === "object" && "severity" in exception) {
        // 22P02: texto que não serve para o tipo da coluna. Um código que não é UUID não existe
        // no banco, então responde 404, como os repositórios que comparam `codigo::text`.
        if (exception.code === "22P02") {
            const uuid = /type uuid/i.test(String(exception.message));
            res.status(uuid ? 404 : 400).json(
                uuid
                    ? { message: "Registro não encontrado.", codigo: "NAO_ENCONTRADO" }
                    : { message: "Algum valor informado não está no formato esperado.", codigo: "FORMATO_INVALIDO" },
            );
            return;
        }
        // 23503 na fase da tarefa: a fase foi excluída por outra pessoa entre a conferência e a gravação (33a).
        if (exception.code === "23503" && exception.constraint === "tarefas_fase_do_projeto") {
            res.status(400).json({ message: MENSAGENS_DE_ERRO.TAREFA.FASE_INVALIDA, codigo: "FASE_INVALIDA" });
            return;
        }
        // 23503 na ligação tarefa x requisito (33b): corrida entre ligar e excluir o mesmo requisito. Excluir um
        // requisito que acabou de ser ligado ("still referenced") = 409; ligar um que acabou de ser excluído = 400.
        if (exception.code === "23503" && exception.constraint === "tarefa_requisitos_requisito_do_projeto") {
            const excluindo = /still referenced|update or delete/i.test(`${exception.detail ?? ""} ${exception.message ?? ""}`);
            res.status(excluindo ? 409 : 400).json(
                excluindo
                    ? { message: MENSAGENS_DE_ERRO.REQUISITO.EM_USO_AGORA, codigo: "REQUISITO_EM_USO" }
                    : { message: MENSAGENS_DE_ERRO.TAREFA.REQUISITO_INVALIDO, codigo: "REQUISITO_INVALIDO" },
            );
            return;
        }
        console.error(exception);
        res.status(500).json({ message: "Erro interno ao acessar o banco de dados." });
        return;
    }
    // Erro inesperado (bug ou `throw new Error` comum). Para 400/404/409, lance a classe certa
    // de shared/erros.
    console.error(exception);
    res.status(500).json({ message: "Erro interno. Tente de novo; se continuar, avise a gestão.", codigo: "ERRO_INTERNO" });
}

/**
 * Única classe que conhece o Express. As rotas falam com a interface Http, então trocar de
 * framework (ou subir um servidor de teste) não mexe nos módulos.
 */
export default class ExpressHttp implements Http {
    private readonly app: any;
    private server: any;

    constructor(private readonly auth: Auth) {
        this.app = express();
        // Atrás do Traefik, o IP real vem em X-Forwarded-For. Só se confia nesse cabeçalho quando a
        // conexão chega de rede local/privada (o Traefik na rede Docker); um cliente direto não o falsifica.
        this.app.set("trust proxy", process.env.TRUST_PROXY ?? "loopback, linklocal, uniquelocal");
        this.app.disable("x-powered-by");
        // A API só devolve JSON e downloads: nada dela deve ser aberto dentro de outra página nem
        // ter o tipo adivinhado pelo navegador (auditoria de 13/11/2026).
        this.app.use((_req: any, res: any, next: any) => {
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("X-Frame-Options", "DENY");
            res.setHeader("Referrer-Policy", "no-referrer");
            // Teste de invasão de 18/12/2026: o navegador passa a recusar HTTP neste endereço por um ano
            // (em HTTP puro, como no desenvolvimento, ele ignora o cabeçalho).
            res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
            next();
        });
        // Comprime as respostas (acima de 1 KB, só tipos compressíveis). /auth fica de fora: as respostas
        // levam tokens no corpo, e comprimir segredo misturado a texto refletido abre risco do tipo BREACH.
        // Aqui a autenticação vai em cabeçalho, não em cookie, então o risco já é baixo; a exclusão é cinto e suspensório.
        this.app.use(compression({ filter: (req: any, res: any) => !/^\/auth(\/|$)/i.test(req.path) && compression.filter(req, res) }));
        // JSON pequeno de propósito; arquivos não passam por aqui, e sim por receberArquivo (até 20 MB).
        this.app.use(express.json({ limit: "2mb" }));
        const origensPermitidas = origensCors();
        // CORS feito à mão: só ecoa a origem se ela estiver na lista. Os cabeçalhos liberados incluem
        // `access-token` (autenticação) e `X-Nome-Arquivo` (nome do arquivo nos uploads). Credentials
        // liberado só para essas origens: em dev (5173 -> 5002) o cookie do "Manter conectado" precisa dele.
        this.app.use((req: any, res: any, next: any) => {
            const origem = req.headers.origin;
            if (origem && origensPermitidas.includes(origem)) {
                res.header("Access-Control-Allow-Origin", origem);
                res.header("Vary", "Origin");
                res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
                res.header("Access-Control-Allow-Headers", "Content-Type, access-token, X-Nome-Arquivo");
                res.header("Access-Control-Allow-Credentials", "true");
            }
            next();
        });
        this.app.options("*", (_req: any, res: any) => res.end());
    }

    /** Lê o corpo como bytes (depois da autenticação, para não aceitar arquivo de quem não está logado). */
    private receberArquivo(opcoes: NonNullable<OpcoesRota["arquivo"]>) {
        const ler = express.raw({ type: () => true, limit: opcoes.limiteBytes });
        return (req: any, res: any, next: any) => {
            const user = req.body?.user;
            // O express.raw pula a leitura quando `_body` está marcado (marca que o express.json deixa
            // ao ler um corpo); zerar garante que os bytes do arquivo sejam lidos aqui.
            req._body = false;
            ler(req, res, (erro: any) => {
                if (erro) {
                    const grande = erro.type === "entity.too.large";
                    res.status(grande ? 413 : 400).json({
                        message: grande ? opcoes.mensagemLimite : "Não foi possível receber o arquivo.",
                        codigo: grande ? (opcoes.codigoLimite ?? "ANEXO_GRANDE_DEMAIS") : "ANEXO_INVALIDO",
                    });
                    return;
                }
                let nome = "";
                try {
                    nome = decodeURIComponent(String(req.headers["x-nome-arquivo"] ?? ""));
                } catch {
                    nome = "";
                }
                const conteudo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
                req.body = { user, arquivo: { nome, conteudo } };
                next();
            });
        };
    }

    private registerRoute(method: HttpMethods, url: string, callback: any, authRequired: boolean, opcoes?: OpcoesRota): void {
        const handlers = authRequired ? [this.auth.execute.bind(this.auth)] : [];
        if (opcoes?.arquivo) handlers.push(this.receberArquivo(opcoes.arquivo));
        handlers.push(async (req: any, res: any) => {
            try {
                const result = await callback(req.params, req.body, req.query, {
                    ip: String(req.ip ?? "desconhecido"),
                    cookies: lerCookies(req.headers.cookie),
                });
                if (result instanceof RespostaArquivo) {
                    // Sempre como download (attachment) e com nosniff: um arquivo enviado nunca é aberto
                    // pelo navegador como página do sistema. Sem cache, porque o conteúdo depende de permissão.
                    try {
                        res.setHeader("Content-Type", result.tipoMime);
                        res.setHeader("Content-Length", String(result.tamanho));
                        res.setHeader("X-Content-Type-Options", "nosniff");
                        if (result.exibicao?.publica) {
                            // Foto de perfil: o nome é um UUID sem dados de pessoa e o arquivo nunca muda.
                            res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(result.nome)}`);
                            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
                            res.setHeader("Cross-Origin-Resource-Policy", "same-site");
                        } else {
                            res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(result.nome)}`);
                            res.setHeader("Cache-Control", "private, no-store");
                        }
                    } catch (erro) {
                        // O arquivo já foi aberto: fecha para não vazar o descritor.
                        if (!Buffer.isBuffer(result.conteudo)) (result.conteudo as any).destroy?.();
                        throw erro;
                    }
                    if (Buffer.isBuffer(result.conteudo)) {
                        res.end(result.conteudo);
                        return;
                    }
                    // Em fluxo: falha depois de começar encerra a conexão (download incompleto), sem JSON.
                    // Com a compressão ativa (tipos comprimíveis), o compression remove o Content-Length.
                    pipeline(result.conteudo, res, (erro) => {
                        if (erro) res.destroy(erro);
                    });
                    return;
                }
                if (result instanceof RespostaComCookies) {
                    // Resposta com cookie nunca vai para cache (leva sessão).
                    res.setHeader("Cache-Control", "no-store");
                    for (const cookie of result.cookies) res.append("Set-Cookie", formatarCookie(cookie));
                    res.status(result.status).json(
                        result.corpo === undefined ? { message: "Operação realizada com sucesso." } : result.corpo,
                    );
                    return;
                }
                if (result instanceof RespostaRedirecionamento) {
                    res.setHeader("Cache-Control", "no-store");
                    res.redirect(302, result.destino);
                    return;
                }
                if (result instanceof RespostaSemConteudo) {
                    res.status(204).end();
                    return;
                }
                res.json(result === undefined ? { message: "Operação realizada com sucesso." } : result);
            } catch (exception: any) {
                responderErro(res, exception);
            }
        });
        this.app[method](url, ...handlers);
    }

    async route(method: HttpMethods, url: string, auth: boolean, callback: any, opcoes?: OpcoesRota): Promise<any> {
        this.registerRoute(method, url, callback, auth, opcoes);
    }

    swagger(specification: object): void {
        // Em produção, a documentação só fica pública se SWAGGER_ENABLED=true.
        const habilitado = process.env.SWAGGER_ENABLED ? process.env.SWAGGER_ENABLED === "true" : process.env.NODE_ENV !== "production";
        if (!habilitado) return;
        this.app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(specification));
        this.app.get("/api-docs.json", (_req: any, res: any) => res.json(specification));
    }

    async listen(port: number): Promise<void> {
        await new Promise<void>((resolve, reject) => {
            this.server = this.app.listen(port, () => resolve());
            this.server.once("error", reject);
        });
    }

    /** Porta efetiva (útil quando o servidor sobe na porta 0, nos testes). */
    porta(): number {
        return this.server?.address()?.port ?? 0;
    }

    async close(): Promise<void> {
        if (!this.server) return;
        await new Promise<void>((resolve) => this.server.close(() => resolve()));
    }
}
