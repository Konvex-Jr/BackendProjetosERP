/**
 * Fila de e-mails, configuração de avisos e rotinas (sessão 32c) contra PostgreSQL de verdade.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import { avisarTarefaRecebida } from "../../source/useCases/avisos/registrarAvisos";
import { NovoEmail } from "../../source/domain/interfaces/EmailPendenteRepositoryInterface";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("fila de e-mails, config de avisos e rotinas contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    const id: Record<string, string> = {};
    const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
    const novaTarefa = async (titulo: string) =>
        (
            await um(
                `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade, criada_por_codigo)
                 VALUES ($1, $2, $3, 'pendente', '2026-11-02', '2026-11-20', 'P3', $4) RETURNING codigo`,
                [titulo, id.projeto, id.coluna, id.ana],
            )
        ).codigo as string;
    const novo = (codigoTarefa: string, extra: Partial<NovoEmail> = {}): NovoEmail => ({
        codigoUsuario: id.ana,
        tipo: "tarefa_recebida",
        codigoTarefa,
        codigoAutor: null,
        diaPrazo: null,
        ...extra,
    });

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        const area = (await um("INSERT INTO areas (nome) VALUES ('Projetos') RETURNING codigo")).codigo;
        id.ana = (
            await um(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ('Ana', 'ana@x.com', true, 'h', 'ativo', '2025-03-01') RETURNING codigo`,
            )
        ).codigo;
        id.projeto = (
            await um(
                `INSERT INTO projetos (nome, descricao, data_inicio, data_fim, area_codigo)
                 VALUES ('Quadro', 'd', '2026-01-01', '2026-12-01', $1) RETURNING codigo`,
                [area],
            )
        ).codigo;
        id.coluna = (
            await um(
                "INSERT INTO colunas_projeto (projeto_codigo, nome, papel, ordem, cor) VALUES ($1, 'A fazer', 'entrada', 0, 'cinza') RETURNING codigo",
                [id.projeto],
            )
        ).codigo;
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    beforeEach(async () => {
        await pool.query("DELETE FROM emails_pendentes");
    });

    it("enfileirar vazio não faz nada", async () => {
        await factory.criarEmailPendenteRepository().enfileirar([]);
        expect((await um("SELECT count(*)::int AS n FROM emails_pendentes")).n).toBe(0);
    });

    it("prazo repetido vira uma linha e o dia volta sem deslocar", async () => {
        const repo = factory.criarEmailPendenteRepository();
        const t = await novaTarefa("P");
        const prazo = novo(t, { tipo: "tarefa_vence_amanha", diaPrazo: new Date("2026-12-01T00:00:00.000Z") });
        await repo.enfileirar([prazo]);
        await repo.enfileirar([prazo]);
        await repo.enfileirar([{ ...prazo, diaPrazo: new Date("2026-12-02T00:00:00.000Z") }]);
        const lista = await factory.emTransacao((f) => f.criarEmailPendenteRepository().pendentes(20));
        expect(lista).toHaveLength(2);
        expect(lista.map((e) => e.diaPrazo!.toISOString()).sort()).toEqual(["2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z"]);
    });

    it("pendentes: ordem, sem enviados nem descartados; falha soma; apagarAntigos", async () => {
        const repo = factory.criarEmailPendenteRepository();
        const [a, b, c, d] = [await novaTarefa("a"), await novaTarefa("b"), await novaTarefa("c"), await novaTarefa("d")];
        for (const t of [a, b, c, d]) {
            await repo.enfileirar([novo(t)]);
            await new Promise((r) => setTimeout(r, 5));
        }
        const lista = await factory.emTransacao((f) => f.criarEmailPendenteRepository().pendentes(20));
        expect(lista.map((e) => e.codigoTarefa)).toEqual([a, b, c, d]);
        await repo.marcarEnviado(lista[0].codigo, new Date("2026-01-01T00:00:00Z"));
        await repo.descartar(lista[1].codigo, new Date("2026-01-02T00:00:00Z"));
        await repo.marcarEnviado(lista[2].codigo, new Date("2026-06-01T00:00:00Z"));
        const resto = await factory.emTransacao((f) => f.criarEmailPendenteRepository().pendentes(20));
        expect(resto.map((e) => e.codigoTarefa)).toEqual([d]);
        expect(await repo.registrarFalha(resto[0].codigo, "x")).toBe(1);
        expect(await repo.registrarFalha(resto[0].codigo, "y")).toBe(2);
        expect(await repo.apagarAntigos(new Date("2026-03-01T00:00:00Z"))).toBe(2);
        expect((await um("SELECT count(*)::int AS n FROM emails_pendentes")).n).toBe(2);
    });

    it("pendentes pula linhas travadas por outra transação", async () => {
        const repo = factory.criarEmailPendenteRepository();
        await repo.enfileirar([novo(await novaTarefa("x"))]);
        const dentro = await factory.emTransacao(async (f) => {
            const meus = await f.criarEmailPendenteRepository().pendentes(20);
            const outros = await factory.emTransacao((g) => g.criarEmailPendenteRepository().pendentes(20));
            return { meus, outros };
        });
        expect(dentro.meus).toHaveLength(1);
        expect(dentro.outros).toHaveLength(0);
    });

    it("config padrão 8 e salvar 12 lê 12", async () => {
        const repo = factory.criarConfigAvisosRepository();
        expect(await repo.obter()).toEqual({ limiteSobrecarga: 8 });
        await repo.salvar({ limiteSobrecarga: 12 });
        expect(await repo.obter()).toEqual({ limiteSobrecarga: 12 });
    });

    it("rotina sem registro é null e registrar sobrescreve", async () => {
        const repo = factory.criarRotinaExecucaoRepository();
        expect(await repo.ultimoDia("prazos")).toBeNull();
        await repo.registrar("prazos", new Date("2026-11-29T00:00:00.000Z"));
        await repo.registrar("prazos", new Date("2026-11-30T00:00:00.000Z"));
        expect(await repo.ultimoDia("prazos")).toEqual(new Date("2026-11-30T00:00:00.000Z"));
    });

    it("rollback depois de avisarTarefaRecebida desfaz aviso e e-mail", async () => {
        await pool.query("DELETE FROM avisos");
        const t = await novaTarefa("R");
        const outro = (
            await um(
                `INSERT INTO usuarios (nome, email, ativo, senha_hash, status, data_entrada)
                 VALUES ('Bia', 'bia@x.com', true, 'h', 'ativo', '2025-03-01') RETURNING codigo`,
            )
        ).codigo;
        const tarefa = { codigo: t, responsaveis: [{ codigo: id.ana }] } as any;
        await expect(
            factory.emTransacao(async (tx) => {
                await avisarTarefaRecebida(tx, null, tarefa, outro);
                throw new Error("falhou");
            }),
        ).rejects.toThrow("falhou");
        expect((await um("SELECT count(*)::int AS n FROM emails_pendentes")).n).toBe(0);
        expect((await um("SELECT count(*)::int AS n FROM avisos")).n).toBe(0);
        await factory.emTransacao((tx) => avisarTarefaRecebida(tx, null, tarefa, outro));
        expect((await um("SELECT count(*)::int AS n FROM emails_pendentes")).n).toBe(1);
        expect((await um("SELECT count(*)::int AS n FROM avisos")).n).toBe(1);
    });

    it("listarComPrazoEm: só abertas, fora da lixeira, nos dias pedidos", async () => {
        const repo = factory.criarTarefaRepository();
        const nova = async (titulo: string, fim: string, status = "pendente") =>
            (
                await um(
                    `INSERT INTO tarefas (titulo, projeto_codigo, coluna_codigo, status, data_inicio, data_fim, prioridade, criada_por_codigo, data_conclusao)
                     VALUES ($1, $2, $3, $4, '2026-11-02', $5, 'P3', $6, $7) RETURNING codigo`,
                    [titulo, id.projeto, id.coluna, status, fim, id.ana, status === "concluida" ? "2026-12-01" : null],
                )
            ).codigo as string;
        const a = await nova("prazo-a", "2026-12-10");
        const b = await nova("prazo-b", "2026-12-12");
        await nova("prazo-c", "2026-12-11");
        await nova("concluida", "2026-12-10", "concluida");
        await nova("analise", "2026-12-12", "analise");
        const lixo = await nova("lixeira", "2026-12-10");
        await pool.query("UPDATE tarefas SET excluida_em = now() WHERE codigo = $1", [lixo]);
        const lista = await repo.listarComPrazoEm([new Date("2026-12-10T00:00:00.000Z"), new Date("2026-12-12T00:00:00.000Z")]);
        expect(lista.map((t) => t.codigo).sort()).toEqual([a, b].sort());
        expect(lista.find((t) => t.codigo === a)!.dataFim.toISOString()).toBe("2026-12-10T00:00:00.000Z");
        expect(await repo.listarComPrazoEm([])).toEqual([]);
    });
});
