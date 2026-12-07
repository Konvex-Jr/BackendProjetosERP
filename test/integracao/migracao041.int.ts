/**
 * Migração 041 (sessão 29b: ajuda do Dash e caixa de sugestões).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 041", () => {
    let pool: Pool;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const permissoesDo = async (cargo: string) =>
        (await pool.query("SELECT permissao FROM cargo_permissoes WHERE cargo_codigo = $1", [cargo])).rows.map((r) => r.permissao);
    const cargo = async (nome: string, posicao: number, permissoes: string[]) => {
        const codigo = (await um("INSERT INTO cargos (nome, posicao) VALUES ($1, $2) RETURNING codigo", [nome, posicao])).codigo;
        for (const p of permissoes) await pool.query("INSERT INTO cargo_permissoes (cargo_codigo, permissao) VALUES ($1, $2)", [codigo, p]);
        return codigo;
    };

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("040"), silencio);
        id.diretor = await cargo("Diretor teste", 2, ["configuracoes.ver"]);
        id.gerente = await cargo("Gerente teste", 3, ["projetos.ver"]);
        await pool.query("DELETE FROM conjunto_permissoes");
        await pool.query(
            "INSERT INTO conjunto_permissoes (conjunto, permissao) VALUES ('sem_cargo', 'configuracoes.ver'), ('trainee', 'projetos.ver')",
        );
        id.ana = (
            await um(
                "INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo') RETURNING codigo",
            )
        ).codigo;
        await aplicarMigracoes(pool, pastaAte("042"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    test("sugestoes.ver vai a quem vê Configurações", async () => {
        expect(await permissoesDo(id.diretor)).toContain("sugestoes.ver");
        expect(await permissoesDo(id.gerente)).not.toContain("sugestoes.ver");
        const conjuntos = (await pool.query("SELECT conjunto FROM conjunto_permissoes WHERE permissao = 'sugestoes.ver'")).rows.map(
            (r) => r.conjunto,
        );
        expect(conjuntos).toEqual(["sem_cargo"]);
    });

    test("sugestão sem texto ou com tipo inválido é recusada", async () => {
        const inserir = (tipo: string, texto: string) =>
            pool.query("INSERT INTO sugestoes (usuario_codigo, autor_nome, tipo, texto) VALUES ($1, 'Ana', $2, $3)", [id.ana, tipo, texto]);
        await expect(inserir("problema", "   ")).rejects.toMatchObject({ code: "23514" });
        await expect(inserir("bug", "algo")).rejects.toMatchObject({ code: "23514" });
        await inserir("melhoria", "Um filtro por data");
        expect((await um("SELECT count(*)::int AS n FROM sugestoes")).n).toBe(1);
    });

    test("chave de ajuda vista: padrão curto e uma por pessoa", async () => {
        const marcar = (chave: string) => pool.query("INSERT INTO ajuda_vistas (usuario_codigo, chave) VALUES ($1, $2)", [id.ana, chave]);
        await marcar("passeio:tarefas");
        await expect(marcar("passeio:tarefas")).rejects.toMatchObject({ code: "23505" });
        await expect(marcar("Tarefas")).rejects.toMatchObject({ code: "23514" });
    });

    test("excluir a pessoa apaga as chaves e mantém a sugestão com o nome", async () => {
        await pool.query("DELETE FROM usuarios WHERE codigo = $1", [id.ana]);
        expect((await um("SELECT count(*)::int AS n FROM ajuda_vistas")).n).toBe(0);
        const s = await um("SELECT usuario_codigo, autor_nome FROM sugestoes");
        expect(s).toEqual({ usuario_codigo: null, autor_nome: "Ana" });
    });
});
