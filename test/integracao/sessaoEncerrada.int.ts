/**
 * Teste de invasão de 18/12/2026: o token de acesso morre com a sessão (migração 043). Contra PostgreSQL de
 * verdade: a coluna `sessao`, a renovação que a mantém e a consulta que diz se a sessão foi encerrada.
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { decode } from "jsonwebtoken";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Usuario from "../../source/domain/entity/Usuario";
import { emitirLembrete, emitirSessao, encerrarTodasAsSessoes, hashToken } from "../../source/useCases/auth/emitirSessao";
import RenovarSessao from "../../source/useCases/auth/RenovarSessao";
import EncerrarSessao from "../../source/useCases/auth/EncerrarSessao";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("sessão do token de acesso (migração 043)", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let ana: Usuario;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        ana = (await factory.criarUsuarioRepository().criar(new Usuario("Ana Souza", "ana@konvexjr.com.br", true, "h")))!;
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    const sessaoDoToken = (token: string) => (decode(token) as { sessao?: string }).sessao;

    test("a renovação mantém a sessão; sair encerra; outra sessão da pessoa segue", async () => {
        const tokens = factory.criarRefreshTokenRepository();
        const primeira = await emitirSessao(factory, ana);
        const outra = await emitirSessao(factory, ana);
        const sessao = sessaoDoToken(primeira.token)!;
        expect(sessao).toMatch(/^[0-9a-f-]{36}$/);
        expect(sessaoDoToken(outra.token)).not.toBe(sessao);

        const renovada = await new RenovarSessao(factory).execute(primeira.refreshToken);
        expect(sessaoDoToken(renovada.token)).toBe(sessao);
        expect((await tokens.buscarPorHash(hashToken(renovada.refreshToken)))?.sessao).toBe(sessao);
        // O token trocado fica revogado e girado: não é encerramento.
        expect(await tokens.sessaoEncerrada(sessao)).toBe(false);

        await new EncerrarSessao(factory).execute(renovada.refreshToken);
        expect(await tokens.sessaoEncerrada(sessao)).toBe(true);
        expect(await tokens.sessaoEncerrada(sessaoDoToken(outra.token)!)).toBe(false);
    });

    test("revogar todas encerra cada sessão aberta; o lembrete não tem sessão", async () => {
        const tokens = factory.criarRefreshTokenRepository();
        const a = await emitirSessao(factory, ana);
        const b = await emitirSessao(factory, ana);
        const lembrete = await emitirLembrete(factory, ana);
        expect((await tokens.buscarPorHash(hashToken(lembrete.token)))?.sessao).toBeNull();

        await tokens.revogarTodosDoUsuario(ana.codigo);
        expect(await tokens.sessaoEncerrada(sessaoDoToken(a.token)!)).toBe(true);
        expect(await tokens.sessaoEncerrada(sessaoDoToken(b.token)!)).toBe(true);
    });

    test("sessão aberta antes da migração (sem código) ganha um na primeira renovação", async () => {
        const antiga = await emitirSessao(factory, ana);
        await pool.query("UPDATE refresh_tokens SET sessao = NULL WHERE token_hash = $1", [hashToken(antiga.refreshToken)]);
        const renovada = await new RenovarSessao(factory).execute(antiga.refreshToken);
        expect(sessaoDoToken(renovada.token)).toMatch(/^[0-9a-f-]{36}$/);
        expect(await factory.criarRefreshTokenRepository().sessaoEncerrada(sessaoDoToken(renovada.token)!)).toBe(false);
    });

    // Revisão da sessão 30: o token novo da renovação nascia logo depois de "encerrar todas" e a sessão seguia viva.
    test("renovação que cruza com encerrar todas as sessões: nada sobra valendo", async () => {
        const tokens = factory.criarRefreshTokenRepository();
        for (let rodada = 0; rodada < 15; rodada++) {
            const sessao = await emitirSessao(factory, ana);
            const codigo = sessaoDoToken(sessao.token)!;
            // A pessoa fica travada por outra conexão: a renovação e o encerramento esperam e saem juntos.
            const trava = await pool.connect();
            await trava.query("BEGIN");
            await trava.query("SELECT 1 FROM usuarios WHERE codigo = $1 FOR UPDATE", [ana.codigo]);
            const primeiro = rodada % 2 === 0;
            const renovando = (primeiro ? Promise.resolve() : new Promise((r) => setTimeout(r, 15))).then(() =>
                new RenovarSessao(factory).execute(sessao.refreshToken).then(
                    (s) => s,
                    () => null,
                ),
            );
            const encerrando = (primeiro ? new Promise((r) => setTimeout(r, 15)) : Promise.resolve()).then(() =>
                encerrarTodasAsSessoes(factory, ana.codigo),
            );
            await new Promise((r) => setTimeout(r, 60));
            await trava.query("COMMIT");
            trava.release();
            const [renovada] = await Promise.all([renovando, encerrando]);

            expect(await tokens.sessaoEncerrada(codigo)).toBe(true);
            if (renovada) {
                const registro = await tokens.buscarPorHash(hashToken(renovada.refreshToken));
                expect(registro?.revogadoEm).not.toBeNull();
            }
        }
    }, 30000);

    test("sair com o token já trocado revoga o que vale da sessão", async () => {
        const tokens = factory.criarRefreshTokenRepository();
        const sessao = await emitirSessao(factory, ana);
        const renovada = await new RenovarSessao(factory).execute(sessao.refreshToken);
        await new EncerrarSessao(factory).execute(sessao.refreshToken);
        expect(await tokens.sessaoEncerrada(sessaoDoToken(sessao.token)!)).toBe(true);
        expect((await tokens.buscarPorHash(hashToken(renovada.refreshToken)))?.revogadoEm).not.toBeNull();
    });
});
