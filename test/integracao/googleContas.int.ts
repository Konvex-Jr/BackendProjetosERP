/**
 * Contas Google e estados do consentimento (sessão 34b) contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("contas Google contra PostgreSQL", () => {
    let pool: Pool;
    let factory: DatabaseRepositoryFactory;
    let ana: string;
    let bia: string;
    const novoUsuario = async (nome: string) =>
        (
            await pool.query(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ($1, $2, true, 'h', 'ativo', '2025-03-01') RETURNING codigo`,
                [nome, `${nome}@x.com`],
            )
        ).rows[0].codigo as string;
    const conta = (usuarioCodigo: string, refreshToken = "v1.a.b.c") => ({
        usuarioCodigo,
        email: "x@konvexjr.com.br",
        refreshToken,
    });

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        factory = new DatabaseRepositoryFactory(new PgConexao(pool));
        ana = await novoUsuario("ana");
        bia = await novoUsuario("bia");
    });

    afterAll(async () => {
        await pool.end();
    });

    it("salvar duas vezes mantém uma linha e zera precisaReconectar", async () => {
        const r = factory.criarGoogleContaRepository();
        await r.salvar(conta(ana));
        await r.marcarReconectar(ana);
        expect((await r.buscar(ana))!.precisaReconectar).toBe(true);
        await r.salvar(conta(ana, "v1.novo.x.y"));
        const c = await r.buscar(ana);
        expect(c).toMatchObject({ refreshToken: "v1.novo.x.y", precisaReconectar: false, email: "x@konvexjr.com.br" });
        expect(c!.conectadoEm).toBeInstanceOf(Date);
        const total = await pool.query("SELECT count(*)::int AS n FROM google_contas WHERE usuario_codigo = $1", [ana]);
        expect(total.rows[0].n).toBe(1);
    });

    it("apagar devolve a conta e depois null", async () => {
        const r = factory.criarGoogleContaRepository();
        await r.salvar(conta(bia));
        expect((await r.apagar(bia))!.usuarioCodigo).toBe(bia);
        expect(await r.buscar(bia)).toBeNull();
        expect(await r.apagar(bia)).toBeNull();
    });

    it("consumirEstado devolve o código uma vez e null na segunda", async () => {
        const r = factory.criarGoogleContaRepository();
        await r.criarEstado("estado-1", ana);
        expect(await r.consumirEstado("estado-1")).toBe(ana);
        expect(await r.consumirEstado("estado-1")).toBeNull();
    });

    it("duas consumições simultâneas: só uma leva o estado", async () => {
        const r = factory.criarGoogleContaRepository();
        await r.criarEstado("estado-2", ana);
        const resultados = await Promise.all([r.consumirEstado("estado-2"), r.consumirEstado("estado-2")]);
        expect(resultados.filter((x) => x === ana)).toHaveLength(1);
    });

    it("estado de 11 minutos atrás devolve null, e criarEstado limpa os velhos", async () => {
        const r = factory.criarGoogleContaRepository();
        await r.criarEstado("estado-velho", ana);
        await pool.query("UPDATE google_estados SET criado_em = now() - interval '11 minutes' WHERE estado = 'estado-velho'");
        expect(await r.consumirEstado("estado-velho")).toBeNull();
        await r.criarEstado("estado-velho2", ana);
        await pool.query("UPDATE google_estados SET criado_em = now() - interval '11 minutes' WHERE estado = 'estado-velho2'");
        await r.criarEstado("estado-novo", ana);
        const restam = await pool.query("SELECT estado FROM google_estados WHERE estado = 'estado-velho2'");
        expect(restam.rows).toHaveLength(0);
        expect(await r.consumirEstado("estado-novo")).toBe(ana);
    });

    it("excluir o usuário apaga a conta e os estados", async () => {
        const r = factory.criarGoogleContaRepository();
        const carla = await novoUsuario("carla");
        await r.salvar(conta(carla));
        await r.criarEstado("estado-carla", carla);
        await pool.query("DELETE FROM usuarios WHERE codigo = $1", [carla]);
        expect(await r.buscar(carla)).toBeNull();
        expect(await r.consumirEstado("estado-carla")).toBeNull();
    });
});
