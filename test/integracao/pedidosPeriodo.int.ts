/**
 * Pedidos de período (sessão 34a) contra PostgreSQL de verdade: os mesmos casos do repositório em memória.
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Area from "../../source/domain/entity/Area";
import Usuario from "../../source/domain/entity/Usuario";
import { permissoesEfetivas } from "../../source/shared/seguranca/permissoesEfetivas";
import { UsuarioAutenticado } from "../../source/shared/seguranca/permissoes";
import GerirPedidosPeriodo from "../../source/useCases/pessoas/GerirPedidosPeriodo";
import GerirPeriodosArea from "../../source/useCases/pessoas/GerirPeriodosArea";
import ConsultarAvisos from "../../source/useCases/avisos/ConsultarAvisos";
import { casosDoRepositorioDePedidos } from "../pedidoPeriodoCasos";
import { darCargoNoBanco } from "./papelBanco";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;

descrever("pedidos de período contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
    });

    afterAll(async () => {
        await conexao.encerrar();
        await pool.end();
    });

    /** Limpa o que os casos criam (a ordem respeita as chaves estrangeiras). */
    async function limpar() {
        await pool.query(
            "DELETE FROM avisos; DELETE FROM pedidos_periodo; DELETE FROM periodos_area; DELETE FROM cargos; DELETE FROM areas",
        );
        await pool.query("DELETE FROM usuarios");
    }

    describe("repositório", () => {
        casosDoRepositorioDePedidos(async () => {
            await limpar();
            return new DatabaseRepositoryFactory(conexao);
        });
    });

    describe("pedir, decidir e cancelar pelo caso de uso", () => {
        const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
        let factory: DatabaseRepositoryFactory;
        let ana: Usuario;
        let gil: Usuario;
        let pri: Usuario;
        let area: Area;
        const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
        /** A pessoa logada, com as permissões e o cargo lidos do banco como o AuthExpress lê. */
        const logado = async (u: Usuario): Promise<UsuarioAutenticado> => ({
            codigo: u.codigo,
            status: u.status,
            ...(await permissoesEfetivas(u, factory)),
        });
        const pedir = async (extra: object = {}) =>
            new GerirPedidosPeriodo(factory).pedir(
                ana.codigo,
                { codigoArea: area.codigo, codigoCargo: null, inicio: dia("2025-03-01"), fim: dia("2025-09-01"), ...extra },
                await logado(ana),
            );
        const resultado = <T>(p: Promise<T>) =>
            p.then(
                (valor) => ({ valor, erro: null as any }),
                (erro) => ({ valor: null, erro }),
            );
        const periodosDaAna = async () =>
            (await um("SELECT count(*)::int AS n FROM periodos_area WHERE usuario_codigo = $1", [ana.codigo])).n;
        const situacao = async (codigo: string) => (await um("SELECT situacao FROM pedidos_periodo WHERE codigo = $1", [codigo]))?.situacao;
        const avisosDoPedido = async (codigo: string) =>
            (
                await pool.query(
                    "SELECT a.tipo, u.nome FROM avisos a JOIN usuarios u ON u.codigo = a.usuario_codigo WHERE a.pedido_codigo = $1 ORDER BY 1, 2",
                    [codigo],
                )
            ).rows.map((l) => `${l.tipo}:${l.nome}`);

        beforeEach(async () => {
            await limpar();
            factory = new DatabaseRepositoryFactory(conexao);
            const usuarios = factory.criarUsuarioRepository();
            ana = (await usuarios.criar(new Usuario("Ana", "ana@konvexjr.com.br", true, "h")))!;
            gil = (await usuarios.criar(new Usuario("Gil", "gil@konvexjr.com.br", true, "h")))!;
            pri = (await usuarios.criar(new Usuario("Pri", "pri@konvexjr.com.br", true, "h")))!;
            await darCargoNoBanco(pool, gil.codigo, "gerente");
            await darCargoNoBanco(pool, pri.codigo, "presidente");
            area = await factory.criarAreaRepository().criar(new Area("Pessoas"));
        });

        test("pedir grava o pedido e avisa quem pode decidir; não cria período", async () => {
            const pedido = await pedir();
            expect(await situacao(pedido.codigo)).toBe("pendente");
            expect(await periodosDaAna()).toBe(0);
            expect(await avisosDoPedido(pedido.codigo)).toEqual(["periodo_para_aprovar:Gil", "periodo_para_aprovar:Pri"]);
            const sininho = await new ConsultarAvisos(factory).listar(await logado(gil));
            expect(sininho.acao).toEqual([
                expect.objectContaining({ motivo: "periodo_para_aprovar", pessoa: expect.objectContaining({ nome: "Ana" }) }),
            ]);
            expect((await um("SELECT count(*)::int AS n FROM emails_pendentes")).n).toBe(0);
        });

        test("dois pedidos iguais ao mesmo tempo: um grava, o outro recebe 409", async () => {
            const respostas = await Promise.all([resultado(pedir()), resultado(pedir())]);
            expect(respostas.filter((r) => !r.erro)).toHaveLength(1);
            expect(respostas.find((r) => r.erro)!.erro).toMatchObject({ codigoHttp: 409, codigo: "PEDIDO_SOBREPOSTO" });
            expect((await um("SELECT count(*)::int AS n FROM pedidos_periodo WHERE usuario_codigo = $1", [ana.codigo])).n).toBe(1);
        });

        test("a posição do cargo muda depois do pedido: vale a posição de agora para decidir", async () => {
            const cargos = factory.criarCargoRepository();
            const doGil = (await um(
                "SELECT c.codigo, c.posicao FROM periodos_area p JOIN cargos c ON c.codigo = p.cargo_codigo WHERE p.usuario_codigo = $1 AND p.fim IS NULL",
                [gil.codigo],
            )) as { codigo: string; posicao: number };
            // Cargo pedido abaixo do Gil: ele pode decidir.
            const { rows } = await pool.query("INSERT INTO cargos (nome, posicao) VALUES ('Cargo pedido', $1) RETURNING codigo", [
                doGil.posicao + 5,
            ]);
            const pedido = await pedir({ codigoCargo: rows[0].codigo });
            expect((await new GerirPedidosPeriodo(factory).listar(ana.codigo, await logado(gil)))[0].podeDecidir).toBe(true);
            // O cargo pedido sobe para acima do Gil: ele deixa de poder decidir, mesmo com o pedido já feito.
            await pool.query("UPDATE cargos SET posicao = $2 WHERE codigo = $1", [rows[0].codigo, doGil.posicao - 1]);
            expect(await cargos.buscarPorCodigo(rows[0].codigo)).toBeTruthy();
            expect((await new GerirPedidosPeriodo(factory).listar(ana.codigo, await logado(gil)))[0].podeDecidir).toBe(false);
            const r = await resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, await logado(gil)));
            expect(r.erro).toMatchObject({ codigoHttp: 403 });
            expect(await situacao(pedido.codigo)).toBe("pendente");
        });

        test("duas aprovações ao mesmo tempo: uma passa, a outra recebe 409, um período só", async () => {
            const pedido = await pedir();
            const [gestorGil, gestorPri] = [await logado(gil), await logado(pri)];
            const respostas = await Promise.all([
                resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, gestorGil)),
                resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, gestorPri)),
            ]);
            const passou = respostas.filter((r) => !r.erro);
            const barrado = respostas.filter((r) => r.erro);
            expect(passou).toHaveLength(1);
            expect(barrado).toHaveLength(1);
            expect(barrado[0].erro).toMatchObject({ codigoHttp: 409, codigo: "PEDIDO_JA_DECIDIDO" });
            expect(await periodosDaAna()).toBe(1);
            expect(await situacao(pedido.codigo)).toBe("aprovado");
            const gravado = await um("SELECT periodo_codigo, decidido_por FROM pedidos_periodo WHERE codigo = $1", [pedido.codigo]);
            expect(gravado.periodo_codigo).toBe(passou[0].valor!.periodo.codigo);
            expect(await avisosDoPedido(pedido.codigo)).toEqual(["periodo_aprovado:Ana"]);
        });

        test("aprovar e recusar ao mesmo tempo: só uma decisão vale", async () => {
            const pedido = await pedir();
            const [gestorGil, gestorPri] = [await logado(gil), await logado(pri)];
            const respostas = await Promise.all([
                resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, gestorGil)),
                resultado(new GerirPedidosPeriodo(factory).recusar(ana.codigo, pedido.codigo, "Datas erradas", gestorPri)),
            ]);
            expect(respostas.filter((r) => r.erro).map((r) => r.erro.codigo)).toEqual(["PEDIDO_JA_DECIDIDO"]);
            const final = await situacao(pedido.codigo);
            expect(await periodosDaAna()).toBe(final === "aprovado" ? 1 : 0);
            expect(await avisosDoPedido(pedido.codigo)).toEqual([final === "aprovado" ? "periodo_aprovado:Ana" : "periodo_recusado:Ana"]);
        });

        test("aprovar depois de a gestão lançar período que cruza: 409 com a regra, pedido pendente", async () => {
            const pedido = await pedir();
            await new GerirPeriodosArea(factory).criar(
                ana.codigo,
                { codigoArea: area.codigo, codigoCargo: null, inicio: dia("2025-08-01"), fim: dia("2025-12-01") },
                gil.codigo,
            );
            const r = await resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, await logado(gil)));
            expect(r.erro).toMatchObject({ codigoHttp: 409, codigo: "PERIODO_SOBREPOSTO" });
            expect(r.erro.message).toContain("01/08/2025");
            expect(await situacao(pedido.codigo)).toBe("pendente");
            expect(await periodosDaAna()).toBe(1);
            expect(await avisosDoPedido(pedido.codigo)).toEqual(["periodo_para_aprovar:Gil", "periodo_para_aprovar:Pri"]);
        });

        test("período que cruza gravado no meio da aprovação: a constraint barra, 409, pedido pendente", async () => {
            const pedido = await pedir();
            const gestor = await logado(gil);
            // Outra transação lança um período que cruza e ainda não confirmou: a aprovação não o vê na conferência
            // e o INSERT dela fica esperando a constraint de exclusão.
            const cliente = await pool.connect();
            let aprovacao: Promise<{ valor: unknown; erro: any }>;
            try {
                await cliente.query("BEGIN");
                await cliente.query(
                    "INSERT INTO periodos_area (usuario_codigo, area_codigo, inicio, fim) VALUES ($1, $2, '2025-08-01', '2025-12-01')",
                    [ana.codigo, area.codigo],
                );
                aprovacao = resultado(new GerirPedidosPeriodo(factory).aprovar(ana.codigo, pedido.codigo, gestor));
                await new Promise((r) => setTimeout(r, 400));
                await cliente.query("COMMIT");
            } finally {
                cliente.release();
            }
            const r = await aprovacao;
            expect(r.erro).toMatchObject({ codigoHttp: 409, codigo: "PERIODO_SOBREPOSTO" });
            expect(await situacao(pedido.codigo)).toBe("pendente");
            expect(await periodosDaAna()).toBe(1);
        });

        test("recusar grava o motivo e troca os avisos; cancelar apaga o pedido e os avisos dele", async () => {
            const recusado = await pedir();
            await new GerirPedidosPeriodo(factory).recusar(ana.codigo, recusado.codigo, "Datas erradas", await logado(gil));
            expect(await um("SELECT situacao, motivo_recusa FROM pedidos_periodo WHERE codigo = $1", [recusado.codigo])).toEqual({
                situacao: "recusado",
                motivo_recusa: "Datas erradas",
            });
            expect(await avisosDoPedido(recusado.codigo)).toEqual(["periodo_recusado:Ana"]);
            const lista = await new GerirPedidosPeriodo(factory).listar(ana.codigo, await logado(ana));
            expect(lista).toEqual([
                expect.objectContaining({ situacao: "recusado", motivoRecusa: "Datas erradas", decididoPorNome: "Gil" }),
            ]);

            const cancelado = await pedir({ inicio: dia("2024-01-01"), fim: dia("2024-06-01") });
            await new GerirPedidosPeriodo(factory).cancelar(ana.codigo, cancelado.codigo, await logado(ana));
            expect(await situacao(cancelado.codigo)).toBeUndefined();
            expect(await avisosDoPedido(cancelado.codigo)).toEqual([]);
            expect(await periodosDaAna()).toBe(0);
        });

        test("pedido pendente não muda as permissões nem o cargo de quem pediu", async () => {
            const diretoria = (await um("INSERT INTO cargos (nome, posicao) VALUES ('Diretora de teste', 2) RETURNING codigo")).codigo;
            const antes = await logado(ana);
            await pedir({ codigoCargo: diretoria });
            expect(await logado(ana)).toEqual(antes);
            expect(antes.cargo).toBeNull();
        });
    });
});
