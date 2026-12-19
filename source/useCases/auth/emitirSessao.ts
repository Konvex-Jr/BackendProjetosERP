import { createHash, randomBytes } from "crypto";
import { sign } from "jsonwebtoken";
import { v4 as uuid } from "uuid";
import Usuario from "../../domain/entity/Usuario";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { obterChavePrivada } from "../../shared/seguranca/chavesJwt";

/** Tempo de vida do token de acesso (padrão 15 minutos). */
export const DURACAO_ACESSO = process.env.JWT_ACCESS_TTL ?? "15m";
/** Tempo de vida do refresh token, em dias (padrão 7). */
export const DIAS_REFRESH = Number(process.env.REFRESH_TOKEN_DIAS ?? 7);
/** "Manter conectado": o lembrete vale 15 dias contados do login (a rotação não renova o prazo). */
export const DIAS_LEMBRETE = 15;

export interface Lembrete {
    /** Token opaco que vai só no cookie HttpOnly (nunca no corpo da resposta). */
    token: string;
    expiraEm: Date;
}

export interface Sessao {
    /** Token de acesso JWT, enviado no cabeçalho access-token. */
    token: string;
    /** Token opaco para renovar a sessão em POST /auth/refresh. */
    refreshToken: string;
    refreshTokenExpiraEm: Date;
    usuario: Usuario;
}

/**
 * O banco guarda só o SHA-256 do refresh token: quem ler a tabela não consegue usar as sessões.
 * Um hash rápido basta (sem bcrypt) porque o token é aleatório e longo, não uma senha escolhida.
 */
export function hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

/**
 * O token leva código, e-mail e a sessão; papel e status são relidos do banco a cada requisição (AuthExpress), que
 * também recusa o token de uma sessão encerrada (teste de invasão de 18/12/2026: valia até 15 minutos depois).
 */
export function gerarTokenAcesso(usuario: Usuario, sessao?: string): string {
    return sign({ codigo: usuario.codigo, email: usuario.email, ...(sessao ? { sessao } : {}) }, obterChavePrivada(), {
        algorithm: "RS256",
        expiresIn: DURACAO_ACESSO as any,
    });
}

/**
 * Emite um token de acesso e um refresh token novo (RF-001). Sem `sessao`, abre uma sessão nova; a renovação passa
 * a sessão do token trocado, para a saída encerrar também os tokens de acesso emitidos antes dela.
 */
export async function emitirSessao(factory: RepositoryFactoryInterface, usuario: Usuario, sessao: string = uuid()): Promise<Sessao> {
    const refreshToken = randomBytes(48).toString("base64url");
    const expiraEm = new Date(Date.now() + DIAS_REFRESH * 24 * 60 * 60 * 1000);
    await factory.criarRefreshTokenRepository().criar({
        codigo: uuid(),
        codigoUsuario: usuario.codigo,
        tokenHash: hashToken(refreshToken),
        expiraEm,
        revogadoEm: null,
        lembrar: false,
        girado: false,
        sessao,
    });
    return { token: gerarTokenAcesso(usuario, sessao), refreshToken, refreshTokenExpiraEm: expiraEm, usuario };
}

/**
 * Emite um token de lembrete (`lembrar = true`), separado dos refresh tokens de aba: o cookie guarda
 * só ele, e cada aba troca o lembrete por uma sessão própria (POST /auth/retomar). Sem `expiraEm`,
 * vale DIAS_LEMBRETE a partir de agora; na rotação, recebe o prazo do anterior.
 */
export async function emitirLembrete(factory: RepositoryFactoryInterface, usuario: Usuario, expiraEm?: Date): Promise<Lembrete> {
    const token = randomBytes(48).toString("base64url");
    const prazo = expiraEm ?? new Date(Date.now() + DIAS_LEMBRETE * 24 * 60 * 60 * 1000);
    await factory.criarRefreshTokenRepository().criar({
        codigo: uuid(),
        codigoUsuario: usuario.codigo,
        tokenHash: hashToken(token),
        expiraEm: prazo,
        revogadoEm: null,
        lembrar: true,
        girado: false,
    });
    return { token, expiraEm: prazo };
}

/**
 * Encerra todas as sessões da pessoa (troca de senha, link de senha, inativação, token reapresentado), com a
 * pessoa travada. A renovação e o login gravam o token novo com a mesma trava: sem ela, um token gravado logo
 * depois desta revogação escapava e a sessão seguia viva.
 */
export async function encerrarTodasAsSessoes(factory: RepositoryFactoryInterface, codigoUsuario: string): Promise<void> {
    await factory.emTransacao(async (f) => {
        await f.criarUsuarioRepository().travar(codigoUsuario);
        await f.criarRefreshTokenRepository().revogarTodosDoUsuario(codigoUsuario);
    });
}

/** Revoga o lembrete informado (cookie), se for mesmo um lembrete. Não falha se já não valer. */
export async function revogarLembrete(factory: RepositoryFactoryInterface, token?: string | null): Promise<void> {
    if (!token || typeof token !== "string") return;
    const tokens = factory.criarRefreshTokenRepository();
    const registro = await tokens.buscarPorHash(hashToken(token));
    if (registro?.lembrar) await tokens.revogar(registro.codigo);
}
