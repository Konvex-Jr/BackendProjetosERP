/**
 * Migração 039 (sessão 35a: permissões de relatórios e histórico de liderança).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 039", () => {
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
    const projeto = async (nome: string, lider: string | null, geral = false) =>
        (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo, lider_codigo, tipo, geral_da_area)
                 VALUES ($1, 'd', '2026-03-10', '2026-12-01', $2, $3, $4, $5) RETURNING codigo`,
                [nome, id.area, lider, geral ? "interno" : "cliente", geral],
            )
        ).codigo;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("039"), silencio);
        id.area = (await um("INSERT INTO areas (nome) VALUES ('Marketing') RETURNING codigo")).codigo;
        id.diretor = await cargo("Diretor teste", 2, ["projetos.abrirTodos", "estrategia.ver"]);
        id.gerente = await cargo("Gerente teste", 3, ["projetos.abrirDaArea", "estrategia.ver"]);
        id.membro = await cargo("Membro teste", 5, ["projetos.ver"]);
        await pool.query("DELETE FROM conjunto_permissoes");
        await pool.query(
            "INSERT INTO conjunto_permissoes (conjunto, permissao) VALUES ('sem_cargo', 'estrategia.ver'), ('trainee', 'projetos.ver')",
        );
        id.ana = (
            await um(
                "INSERT INTO usuarios (nome, email, ativo, senha_hash, status) VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo') RETURNING codigo",
            )
        ).codigo;
        id.comLider = await projeto("Com líder", id.ana);
        id.semLider = await projeto("Sem líder", null);
        id.geral = await projeto("Marketing geral", null, true);
        await aplicarMigracoes(pool, pastaAte("042"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    it("quem abre todos os projetos ganha relatórios de toda a EJ", async () => {
        expect(await permissoesDo(id.diretor)).toEqual(expect.arrayContaining(["relatorios.verTodos", "relatorios.verDaArea"]));
    });

    it("quem vê Relatórios ganha os da própria área, sem os de toda a EJ", async () => {
        const p = await permissoesDo(id.gerente);
        expect(p).toContain("relatorios.verDaArea");
        expect(p).not.toContain("relatorios.verTodos");
    });

    it("membro não ganha nenhuma das duas", async () => {
        const p = await permissoesDo(id.membro);
        expect(p).not.toContain("relatorios.verDaArea");
        expect(p).not.toContain("relatorios.verTodos");
    });

    it("conjuntos seguem a mesma regra", async () => {
        const linhas = (await pool.query("SELECT conjunto, permissao FROM conjunto_permissoes")).rows;
        expect(linhas).toContainEqual({ conjunto: "sem_cargo", permissao: "relatorios.verDaArea" });
        expect(linhas.filter((l) => l.conjunto === "trainee").map((l) => l.permissao)).toEqual(["projetos.ver"]);
    });

    it("projeto com líder ganha uma liderança aberta desde o início do projeto", async () => {
        const linhas = (
            await pool.query(
                "SELECT usuario_codigo, to_char(inicio, 'YYYY-MM-DD') AS inicio, fim FROM liderancas_projeto WHERE projeto_codigo = $1",
                [id.comLider],
            )
        ).rows;
        expect(linhas).toEqual([{ usuario_codigo: id.ana, inicio: "2026-03-10", fim: null }]);
    });

    it("projeto sem líder e projeto geral ficam sem liderança", async () => {
        const n = await um("SELECT count(*)::int AS n FROM liderancas_projeto WHERE projeto_codigo = ANY($1)", [[id.semLider, id.geral]]);
        expect(n.n).toBe(0);
    });

    it("uma só liderança aberta por projeto e fim depois do início", async () => {
        const erro = async (sql: string, params: unknown[]) => {
            try {
                await pool.query(sql, params);
                return null;
            } catch (e: any) {
                return e.code;
            }
        };
        expect(
            await erro("INSERT INTO liderancas_projeto (projeto_codigo, usuario_codigo, inicio) VALUES ($1, $2, '2026-04-01')", [
                id.comLider,
                id.ana,
            ]),
        ).toBe("23505");
        expect(
            await erro(
                "INSERT INTO liderancas_projeto (projeto_codigo, usuario_codigo, inicio, fim) VALUES ($1, $2, '2026-04-01', '2026-04-01')",
                [id.semLider, id.ana],
            ),
        ).toBe("23514");
    });
});
