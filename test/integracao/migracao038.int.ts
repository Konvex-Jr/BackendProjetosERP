/**
 * Migração 038 (sessão 34b: Google Agenda; o link da agenda do perfil sai).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import path from "path";
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;
const PASTA = path.resolve(__dirname, "../../migrations");

descrever("migração 038", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const codigoDoErro = async (sql: string, params: unknown[] = []) => {
        try {
            await pool.query(sql, params);
            return null;
        } catch (e: any) {
            return e.code as string;
        }
    };

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        // Estado de antes: pessoa com link da agenda e reunião já gravada.
        await aplicarMigracoes(pool, pastaAte("037"), silencio);
        id.pessoa = (
            await um(
                "INSERT INTO usuarios (nome, email, calendario_url) VALUES ('Ana Antiga', 'ana@konvex.test', 'https://cal.exemplo.com/ana') RETURNING codigo",
            )
        ).codigo;
        id.reuniao = (
            await um(
                "INSERT INTO reunioes (titulo, data, hora, duracao_minutos, criado_por) VALUES ('Alinhamento', '2026-12-10', '10:00', 60, $1) RETURNING codigo",
                [id.pessoa],
            )
        ).codigo;
        await aplicarMigracoes(pool, pastaAte("042"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    it("apaga a coluna do link da agenda", async () => {
        const coluna = await um(
            "SELECT 1 AS ok FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name = 'calendario_url'",
        );
        expect(coluna).toBeUndefined();
    });

    it("reunião antiga fica com google_estado 'nunca'", async () => {
        expect((await um("SELECT google_estado FROM reunioes WHERE codigo = $1", [id.reuniao])).google_estado).toBe("nunca");
    });

    it("google_estado só aceita nunca, em_dia e pendente", async () => {
        for (const estado of ["em_dia", "pendente", "nunca"]) {
            expect(await codigoDoErro("UPDATE reunioes SET google_estado = $2 WHERE codigo = $1", [id.reuniao, estado])).toBeNull();
        }
        expect(await codigoDoErro("UPDATE reunioes SET google_estado = 'feito' WHERE codigo = $1", [id.reuniao])).toBe("23514");
    });

    it("google_contas: uma por pessoa, sem reconexão pendente por padrão, some com a pessoa", async () => {
        await pool.query("INSERT INTO google_contas (usuario_codigo, email, refresh_token) VALUES ($1, 'ana@konvexjr.com.br', 'cifrado')", [
            id.pessoa,
        ]);
        const conta = await um("SELECT precisa_reconectar, conectado_em FROM google_contas WHERE usuario_codigo = $1", [id.pessoa]);
        expect(conta.precisa_reconectar).toBe(false);
        expect(conta.conectado_em).toBeInstanceOf(Date);
        expect(
            await codigoDoErro("INSERT INTO google_contas (usuario_codigo, email, refresh_token) VALUES ($1, 'x@konvexjr.com.br', 'y')", [
                id.pessoa,
            ]),
        ).toBe("23505");
        const outra = (await um("INSERT INTO usuarios (nome, email) VALUES ('Bia', 'bia@konvex.test') RETURNING codigo")).codigo;
        await pool.query("INSERT INTO google_contas (usuario_codigo, email, refresh_token) VALUES ($1, 'bia@konvexjr.com.br', 'c')", [
            outra,
        ]);
        await pool.query("DELETE FROM usuarios WHERE codigo = $1", [outra]);
        expect((await um("SELECT count(*)::int AS n FROM google_contas WHERE usuario_codigo = $1", [outra])).n).toBe(0);
    });

    it("google_estados: estado único, some com a pessoa", async () => {
        const outra = (await um("INSERT INTO usuarios (nome, email) VALUES ('Caio', 'caio@konvex.test') RETURNING codigo")).codigo;
        await pool.query("INSERT INTO google_estados (estado, usuario_codigo) VALUES ('abc', $1)", [outra]);
        expect(await codigoDoErro("INSERT INTO google_estados (estado, usuario_codigo) VALUES ('abc', $1)", [outra])).toBe("23505");
        expect((await um("SELECT criado_em FROM google_estados WHERE estado = 'abc'")).criado_em).toBeInstanceOf(Date);
        await pool.query("DELETE FROM usuarios WHERE codigo = $1", [outra]);
        expect((await um("SELECT count(*)::int AS n FROM google_estados WHERE estado = 'abc'")).n).toBe(0);
    });

    it("rodar a 038 de novo não quebra nem apaga dados", async () => {
        await pool.query("UPDATE reunioes SET google_estado = 'em_dia' WHERE codigo = $1", [id.reuniao]);
        const sql = (await import("fs")).readFileSync(path.join(PASTA, "038_google_agenda.sql"), "utf8");
        await pool.query(sql);
        expect((await um("SELECT google_estado FROM reunioes WHERE codigo = $1", [id.reuniao])).google_estado).toBe("em_dia");
        expect((await um("SELECT count(*)::int AS n FROM google_contas")).n).toBe(1);
    });
});
