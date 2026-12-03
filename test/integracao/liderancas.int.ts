/**
 * Integração: histórico de liderança gravado pelo repositório de projetos (sessão 35a). Mesmos casos do
 * test/liderancasProjeto.test.ts (memória).
 * Uso: DATABASE_URL_TESTE=postgresql://... npm run test:integracao
 * ATENÇÃO: apaga e recria o schema "public" do banco informado.
 */
import { Pool } from "pg";
import { aplicarMigracoes } from "../../source/infra/database/migracoes";
import PgConexao from "../../source/infra/database/PgConexao";
import DatabaseRepositoryFactory from "../../source/infra/repository/DatabaseRepositoryFactory";
import Projeto from "../../source/domain/entity/Projeto";
import Usuario from "../../source/domain/entity/Usuario";
import SenioridadeUsuario from "../../source/domain/entity/SenioridadeUsuario";

const URL_TESTE = process.env.DATABASE_URL_TESTE;
const descrever = URL_TESTE ? describe : describe.skip;
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const hojeIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

descrever("histórico de liderança contra PostgreSQL", () => {
    let pool: Pool;
    let conexao: PgConexao;
    let factory: DatabaseRepositoryFactory;
    let a: Usuario;
    let b: Usuario;

    beforeAll(async () => {
        pool = new Pool({ connectionString: URL_TESTE });
        await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        await aplicarMigracoes(pool, undefined, () => undefined);
        conexao = PgConexao.criar(URL_TESTE!);
        factory = new DatabaseRepositoryFactory(conexao);
        const senioridade = new SenioridadeUsuario("pleno", "Pleno", 75);
        a = new Usuario("Ana", "ana@teste.com", true, "hash", senioridade);
        b = new Usuario("Bia", "bia@teste.com", true, "hash", senioridade);
        await factory.criarUsuarioRepository().criar(a);
        await factory.criarUsuarioRepository().criar(b);
    }, 60000);

    afterAll(async () => {
        await conexao?.encerrar();
        await pool?.end();
    });

    async function criar(lider: Usuario | null, inicio = dia(hojeIso())) {
        const fim = new Date(inicio.getTime() + 90 * 86_400_000);
        const projeto = new Projeto("Liderado", "d", inicio, fim, undefined, [a, b], crypto.randomUUID()).copiar({ lider });
        return factory.criarProjetoRepository().criar(projeto);
    }
    const resumo = async (codigoProjeto: string) =>
        (
            await pool.query(
                `SELECT usuario_codigo AS u, to_char(inicio, 'YYYY-MM-DD') AS i, COALESCE(to_char(fim, 'YYYY-MM-DD'), 'aberta') AS f
                 FROM liderancas_projeto WHERE projeto_codigo = $1 ORDER BY inicio, f`,
                [codigoProjeto],
            )
        ).rows.map((r) => `${r.u} ${r.i} ${r.f}`);
    const recuarAberta = (codigoProjeto: string, inicio: string) =>
        pool.query("UPDATE liderancas_projeto SET inicio = $2 WHERE projeto_codigo = $1 AND fim IS NULL", [codigoProjeto, inicio]);

    test("criar com líder abre uma liderança desde hoje", async () => {
        const p = await criar(a);
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} ${hojeIso()} aberta`]);
    });

    test("trocar o líder num dia posterior fecha a anterior e abre a nova", async () => {
        const p = await criar(a);
        await recuarAberta(p.codigo, "2026-11-01");
        await factory.criarProjetoRepository().editar(p.copiar({ lider: b }));
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} 2026-11-01 ${hojeIso()}`, `${b.codigo} ${hojeIso()} aberta`]);
    });

    test("trocar e destrocar no mesmo dia não deixa liderança de zero dias", async () => {
        const p = await criar(a);
        await recuarAberta(p.codigo, "2026-11-01");
        await factory.criarProjetoRepository().editar(p.copiar({ lider: b }));
        await factory.criarProjetoRepository().editar(p.copiar({ lider: a }));
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} 2026-11-01 ${hojeIso()}`, `${a.codigo} ${hojeIso()} aberta`]);
    });

    test("tirar o líder fecha a liderança aberta", async () => {
        const p = await criar(a);
        await recuarAberta(p.codigo, "2026-11-01");
        await factory.criarProjetoRepository().editar(p.copiar({ lider: null }));
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} 2026-11-01 ${hojeIso()}`]);
    });

    test("editar sem mudar o líder não mexe no histórico", async () => {
        const p = await criar(a);
        await factory.criarProjetoRepository().editar(p.copiar({ nome: "Outro" } as any));
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} ${hojeIso()} aberta`]);
        const lidas = (await factory.criarProjetoRepository().listarLiderancas()).filter((l) => l.codigoProjeto === p.codigo);
        expect(lidas).toHaveLength(1);
        expect(lidas[0].fim).toBeNull();
    });

    test("projeto criado com início no passado: a liderança começa no início do projeto", async () => {
        const p = await criar(a, dia("2026-10-12"));
        expect(await resumo(p.codigo)).toEqual([`${a.codigo} 2026-10-12 aberta`]);
    });
});
