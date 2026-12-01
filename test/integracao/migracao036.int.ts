/**
 * Migração 036 (sessão 33b: requisitos do projeto ligados às tarefas).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import { pastaAte } from "./pastaMigracoes";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const silencio = () => undefined;

descrever("migração 036", () => {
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

    async function projetoComTarefa(nome: string) {
        const projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ($1, 'd', '2026-01-01', '2026-12-01', $2) RETURNING codigo`,
                [nome, id.area],
            )
        ).codigo;
        const coluna = (
            await um(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'A fazer', 'entrada', 0, 'cinza') RETURNING codigo",
                [projeto],
            )
        ).codigo;
        const tarefa = (
            await um(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim)
                 VALUES ('T', $1, $2, 'pendente', '2026-11-02', '2026-11-20') RETURNING codigo`,
                [projeto, coluna],
            )
        ).codigo;
        return { projeto, tarefa };
    }
    const requisito = async (projeto: string, tipo: string, numero: number, texto = "Texto") =>
        (
            await um("INSERT INTO requisitos_projeto (projeto_codigo, tipo, numero, texto) VALUES ($1, $2, $3, $4) RETURNING codigo", [
                projeto,
                tipo,
                numero,
                texto,
            ])
        ).codigo;
    const ligar = (tarefa: string, req: string, projeto: string) =>
        "INSERT INTO tarefa_requisitos (tarefa_codigo, requisito_codigo, projeto_codigo) VALUES ('" +
        tarefa +
        "', '" +
        req +
        "', '" +
        projeto +
        "')";

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, pastaAte("037"), silencio);
        id.area = (await um("INSERT INTO areas (nome) VALUES ('Projetos') RETURNING codigo")).codigo;
        const a = await projetoComTarefa("Quadro");
        const b = await projetoComTarefa("Outro");
        Object.assign(id, { projeto: a.projeto, tarefa: a.tarefa, outro: b.projeto, tarefaOutro: b.tarefa });
    });

    afterAll(async () => {
        await pool.end();
    });

    it("não repete tipo e número no mesmo projeto", async () => {
        await requisito(id.projeto, "RF", 1);
        expect(
            await codigoDoErro("INSERT INTO requisitos_projeto (projeto_codigo, tipo, numero, texto) VALUES ($1, 'RF', 1, 'x')", [
                id.projeto,
            ]),
        ).toBe("23505");
        // Outro projeto pode ter o RF01 dele.
        await requisito(id.outro, "RF", 1);
    });

    it("recusa tipo desconhecido, número zero e texto vazio", async () => {
        const inserir = (tipo: string, numero: number, texto: string) =>
            codigoDoErro("INSERT INTO requisitos_projeto (projeto_codigo, tipo, numero, texto) VALUES ($1, $2, $3, $4)", [
                id.projeto,
                tipo,
                numero,
                texto,
            ]);
        expect(await inserir("XX", 9, "x")).toBe("23514");
        expect(await inserir("RN", 0, "x")).toBe("23514");
        expect(await inserir("RN", 9, "   ")).toBe("23514");
    });

    it("não liga tarefa a requisito de outro projeto", async () => {
        const doOutro = await requisito(id.outro, "RN", 1);
        expect(await codigoDoErro(ligar(id.tarefa, doOutro, id.projeto))).toBe("23503");
        expect(await codigoDoErro(ligar(id.tarefa, doOutro, id.outro))).toBe("23503");
    });

    it("requisito ligado não se apaga; apagar a tarefa solta a ligação", async () => {
        const req = await requisito(id.projeto, "AC", 1);
        await pool.query(ligar(id.tarefa, req, id.projeto));
        expect(await codigoDoErro("DELETE FROM requisitos_projeto WHERE codigo = $1", [req])).toBe("23503");
        await pool.query("DELETE FROM tarefas WHERE codigo = $1", [id.tarefa]);
        expect((await um("SELECT count(*)::int AS n FROM tarefa_requisitos WHERE requisito_codigo = $1", [req])).n).toBe(0);
        await pool.query("DELETE FROM requisitos_projeto WHERE codigo = $1", [req]);
    });

    it("histórico aceita o tipo requisitos", async () => {
        await pool.query("INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo) VALUES ($1, $2, 'T', 'requisitos')", [
            id.tarefaOutro,
            id.outro,
        ]);
    });
});
