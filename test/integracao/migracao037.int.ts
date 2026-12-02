/**
 * Migração 037 (sessão 34a: data de nascimento, parabéns visto e pedidos de período).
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

descrever("migração 037", () => {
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
    const pedido = async (inicio: string, fim: string | null) =>
        (
            await um("INSERT INTO pedidos_periodo (usuario_codigo, area_codigo, inicio, fim) VALUES ($1, $2, $3, $4) RETURNING *", [
                id.pessoa,
                id.area,
                inicio,
                fim,
            ])
        ).codigo as string;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        // Estado de antes: pessoa e aviso antigos, gravados sem as colunas novas.
        await aplicarMigracoes(pool, pastaAte("037"), silencio);
        id.pessoa = (await um("INSERT INTO usuarios (nome, email) VALUES ('Ana Antiga', 'ana@konvex.test') RETURNING codigo")).codigo;
        id.area = (await um("INSERT INTO areas (nome) VALUES ('Pessoas') RETURNING codigo")).codigo;
        id.avisoAntigo = (
            await um("INSERT INTO avisos (usuario_codigo, tipo) VALUES ($1, 'capacitacao_nova') RETURNING codigo", [id.pessoa])
        ).codigo;
        await aplicarMigracoes(pool, path.resolve(__dirname, "../../migrations"), silencio);
    });

    afterAll(async () => {
        await pool.end();
    });

    it("pessoa antiga fica sem nascimento e sem parabéns visto", async () => {
        const pessoa = await um("SELECT nascimento, parabens_visto_em FROM usuarios WHERE codigo = $1", [id.pessoa]);
        expect(pessoa).toEqual({ nascimento: null, parabens_visto_em: null });
    });

    it("aviso antigo continua, sem pedido", async () => {
        const aviso = await um("SELECT tipo, pedido_codigo FROM avisos WHERE codigo = $1", [id.avisoAntigo]);
        expect(aviso).toEqual({ tipo: "capacitacao_nova", pedido_codigo: null });
    });

    it("pedido nasce pendente e exige fim depois do início", async () => {
        const codigo = await pedido("2025-03-01", "2025-09-01");
        const lido = await um("SELECT situacao, motivo_recusa, decidido_por, periodo_codigo FROM pedidos_periodo WHERE codigo = $1", [
            codigo,
        ]);
        expect(lido).toEqual({ situacao: "pendente", motivo_recusa: null, decidido_por: null, periodo_codigo: null });
        const inserir = (inicio: string, fim: string | null) =>
            codigoDoErro("INSERT INTO pedidos_periodo (usuario_codigo, area_codigo, inicio, fim) VALUES ($1, $2, $3, $4)", [
                id.pessoa,
                id.area,
                inicio,
                fim,
            ]);
        expect(await inserir("2025-03-01", "2025-03-01")).toBe("23514");
        expect(await inserir("2025-03-02", "2025-03-01")).toBe("23514");
        expect(await inserir("2025-03-01", null)).toBe("23502");
    });

    it("recusa situação desconhecida", async () => {
        const codigo = await pedido("2024-01-01", "2024-02-01");
        expect(await codigoDoErro("UPDATE pedidos_periodo SET situacao = 'cancelado' WHERE codigo = $1", [codigo])).toBe("23514");
        await pool.query("UPDATE pedidos_periodo SET situacao = 'recusado', motivo_recusa = 'x' WHERE codigo = $1", [codigo]);
    });

    it("aceita os três tipos de aviso de período e os antigos; recusa tipo inexistente", async () => {
        const codigo = await pedido("2023-01-01", "2023-02-01");
        const avisar = (tipo: string) =>
            codigoDoErro("INSERT INTO avisos (usuario_codigo, tipo, pedido_codigo) VALUES ($1, $2, $3)", [id.pessoa, tipo, codigo]);
        for (const tipo of ["periodo_para_aprovar", "periodo_aprovado", "periodo_recusado"]) expect(await avisar(tipo)).toBeNull();
        for (const tipo of ["tarefa_recebida", "capacitacao_nova", "tarefa_para_aprovar", "tarefa_aprovada", "tarefa_devolvida"]) {
            expect(await codigoDoErro("INSERT INTO avisos (usuario_codigo, tipo) VALUES ($1, $2)", [id.pessoa, tipo])).toBeNull();
        }
        expect(await avisar("periodo_cancelado")).toBe("23514");
    });

    it("excluir o pedido apaga os avisos dele e só eles", async () => {
        const codigo = await pedido("2022-01-01", "2022-02-01");
        await pool.query("INSERT INTO avisos (usuario_codigo, tipo, pedido_codigo) VALUES ($1, 'periodo_para_aprovar', $2)", [
            id.pessoa,
            codigo,
        ]);
        await pool.query("DELETE FROM pedidos_periodo WHERE codigo = $1", [codigo]);
        expect((await um("SELECT count(*)::int AS n FROM avisos WHERE pedido_codigo = $1", [codigo])).n).toBe(0);
        expect((await um("SELECT count(*)::int AS n FROM avisos WHERE codigo = $1", [id.avisoAntigo])).n).toBe(1);
    });

    it("e-mails pendentes seguem sem tipo de período (sem e-mail nesta sessão)", async () => {
        const regra = await um(
            "SELECT pg_get_constraintdef(oid) AS texto FROM pg_constraint WHERE conname = 'emails_pendentes_tipo_check'",
        );
        expect(regra.texto).toContain("tarefa_recebida");
        expect(regra.texto).not.toContain("periodo_");
    });

    it("excluir o período aprovado solta o vínculo do pedido", async () => {
        const codigo = await pedido("2021-01-01", "2021-02-01");
        const periodo = (
            await um(
                "INSERT INTO periodos_area (usuario_codigo, area_codigo, inicio, fim) VALUES ($1, $2, '2021-01-01', '2021-02-01') RETURNING codigo",
                [id.pessoa, id.area],
            )
        ).codigo;
        await pool.query("UPDATE pedidos_periodo SET situacao = 'aprovado', periodo_codigo = $2 WHERE codigo = $1", [codigo, periodo]);
        await pool.query("DELETE FROM periodos_area WHERE codigo = $1", [periodo]);
        expect((await um("SELECT periodo_codigo FROM pedidos_periodo WHERE codigo = $1", [codigo])).periodo_codigo).toBeNull();
    });
});
