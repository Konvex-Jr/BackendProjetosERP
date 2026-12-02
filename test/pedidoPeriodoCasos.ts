import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PedidoPeriodo from "../source/domain/entity/PedidoPeriodo";
import Usuario from "../source/domain/entity/Usuario";
import RepositoryFactoryInterface from "../source/domain/interfaces/RepositoryFactoryInterface";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * Casos do repositório de pedidos de período e dos avisos de pedido (sessão 34a), iguais para a versão em
 * memória (test/pedidoPeriodoRepository.test.ts) e para a em banco (test/integracao/pedidosPeriodo.int.ts).
 * `novaFactory` devolve uma factory limpa a cada caso.
 */
export function casosDoRepositorioDePedidos(novaFactory: () => Promise<RepositoryFactoryInterface>): void {
    let f: RepositoryFactoryInterface;
    let ana: Usuario;
    let gil: Usuario;
    let area: Area;
    let cargo: Cargo;

    const pedido = (extra: Partial<ConstructorParameters<typeof PedidoPeriodo>[0]> = {}) =>
        new PedidoPeriodo({
            codigoUsuario: ana.codigo,
            area: { codigo: area.codigo, nome: area.nome },
            cargo: null,
            inicio: dia("2025-03-01"),
            fim: dia("2025-09-01"),
            ...extra,
        });
    const aviso = (codigoUsuario: string, tipo: any, codigoPedido: string | null) => ({
        codigoUsuario,
        tipo,
        codigoTarefa: null,
        codigoCapacitacao: null,
        codigoAutor: null,
        codigoPedido,
    });

    beforeEach(async () => {
        f = await novaFactory();
        ana = (await f.criarUsuarioRepository().criar(new Usuario("Ana", "ana@konvexjr.com.br", true, "h")))!;
        gil = (await f.criarUsuarioRepository().criar(new Usuario("Gil", "gil@konvexjr.com.br", true, "h")))!;
        area = await f.criarAreaRepository().criar(new Area("Pessoas"));
        cargo = await f.criarCargoRepository().criar(new Cargo("Assessor"));
    });

    test("criar e ler: nasce pendente, com área, cargo e os dias certos", async () => {
        const repo = f.criarPedidoPeriodoRepository();
        const criado = await repo.criar(pedido({ cargo: { codigo: cargo.codigo, nome: cargo.nome, posicao: cargo.posicao } }));
        const lido = (await repo.buscarPorCodigo(criado.codigo))!;
        expect(lido).toMatchObject({
            codigo: criado.codigo,
            codigoUsuario: ana.codigo,
            area: { codigo: area.codigo, nome: "Pessoas" },
            cargo: { codigo: cargo.codigo, nome: "Assessor", posicao: 4 },
            situacao: "pendente",
            motivoRecusa: null,
            decididoPor: null,
            decididoEm: null,
            codigoPeriodo: null,
        });
        expect(lido.inicio.toISOString()).toBe("2025-03-01T00:00:00.000Z");
        expect(lido.fim.toISOString()).toBe("2025-09-01T00:00:00.000Z");
        expect(lido.criadoEm).toBeInstanceOf(Date);
        expect(lido.pendente).toBe(true);
        expect(await repo.buscarPorCodigo("00000000-0000-4000-8000-000000000000")).toBeNull();
    });

    test("listarDe traz só os da pessoa, mais recentes primeiro, sem cargo quando não há", async () => {
        const repo = f.criarPedidoPeriodoRepository();
        const antigo = await repo.criar(pedido({ criadoEm: new Date("2026-11-01T10:00:00Z") }));
        const novo = await repo.criar(
            pedido({ inicio: dia("2024-01-01"), fim: dia("2024-06-01"), criadoEm: new Date("2026-11-02T10:00:00Z") }),
        );
        await repo.criar(pedido({ codigoUsuario: gil.codigo }));
        const lista = await repo.listarDe(ana.codigo);
        expect(lista.map((p) => p.codigo)).toEqual([novo.codigo, antigo.codigo]);
        expect(lista[0].cargo).toBeNull();
        expect(await repo.listarDe("00000000-0000-4000-8000-000000000000")).toEqual([]);
    });

    test("decidir grava situação, motivo, quem, quando e o período; travar devolve o pedido", async () => {
        const repo = f.criarPedidoPeriodoRepository();
        const recusado = await repo.criar(pedido());
        const quando = new Date("2026-12-02T12:00:00.000Z");
        await repo.decidir(recusado.codigo, {
            situacao: "recusado",
            motivoRecusa: "Datas erradas",
            decididoPor: gil.codigo,
            decididoEm: quando,
            codigoPeriodo: null,
        });
        const lido = (await repo.travar(recusado.codigo))!;
        expect(lido).toMatchObject({ situacao: "recusado", motivoRecusa: "Datas erradas", decididoPor: gil.codigo, codigoPeriodo: null });
        expect(lido.decididoEm?.toISOString()).toBe(quando.toISOString());
        expect(lido.pendente).toBe(false);
        // O resto do pedido não muda.
        expect(lido.inicio.toISOString()).toBe("2025-03-01T00:00:00.000Z");
        expect(await repo.travar("00000000-0000-4000-8000-000000000000")).toBeNull();
        await expect(
            repo.decidir("00000000-0000-4000-8000-000000000000", {
                situacao: "recusado",
                motivoRecusa: "x",
                decididoPor: gil.codigo,
                decididoEm: quando,
                codigoPeriodo: null,
            }),
        ).rejects.toThrow("Pedido não encontrado.");
    });

    test("excluir tira o pedido; excluir de novo: não encontrado", async () => {
        const repo = f.criarPedidoPeriodoRepository();
        const criado = await repo.criar(pedido());
        await repo.excluir(criado.codigo);
        expect(await repo.buscarPorCodigo(criado.codigo)).toBeNull();
        await expect(repo.excluir(criado.codigo)).rejects.toThrow("Pedido não encontrado.");
    });

    test("aviso de pedido guarda o código do pedido; os de antes seguem sem", async () => {
        const pedidos = f.criarPedidoPeriodoRepository();
        const avisos = f.criarAvisoRepository();
        const p = await pedidos.criar(pedido());
        const gravados = await avisos.criarVarios([
            aviso(gil.codigo, "periodo_para_aprovar", p.codigo),
            { codigoUsuario: gil.codigo, tipo: "capacitacao_nova", codigoTarefa: null, codigoCapacitacao: null, codigoAutor: null },
        ]);
        expect(gravados).toHaveLength(2);
        const lista = await avisos.listarDoUsuario(gil.codigo);
        expect(lista.map((a) => [a.tipo, a.codigoPedido]).sort()).toEqual([
            ["capacitacao_nova", null],
            ["periodo_para_aprovar", p.codigo],
        ]);
    });

    test("excluirDoPedido tira só os avisos daquele pedido; com tipo, só os daquele tipo", async () => {
        const pedidos = f.criarPedidoPeriodoRepository();
        const avisos = f.criarAvisoRepository();
        const um = await pedidos.criar(pedido());
        const outro = await pedidos.criar(pedido({ inicio: dia("2024-01-01"), fim: dia("2024-06-01") }));
        await avisos.criarVarios([
            aviso(gil.codigo, "periodo_para_aprovar", um.codigo),
            aviso(ana.codigo, "periodo_aprovado", um.codigo),
            aviso(gil.codigo, "periodo_para_aprovar", outro.codigo),
            aviso(gil.codigo, "capacitacao_nova", null),
        ]);
        const tipos = async (u: Usuario) => (await avisos.listarDoUsuario(u.codigo)).map((a) => [a.tipo, a.codigoPedido]).sort();

        await avisos.excluirDoPedido(um.codigo, "periodo_para_aprovar");
        expect(await tipos(gil)).toEqual([
            ["capacitacao_nova", null],
            ["periodo_para_aprovar", outro.codigo],
        ]);
        expect(await tipos(ana)).toEqual([["periodo_aprovado", um.codigo]]);

        await avisos.excluirDoPedido(um.codigo);
        expect(await tipos(ana)).toEqual([]);
        expect(await tipos(gil)).toHaveLength(2);
    });

    test("apagarLidosAntes mantém o pedido para aprovar lido (só sai com a decisão)", async () => {
        const pedidos = f.criarPedidoPeriodoRepository();
        const avisos = f.criarAvisoRepository();
        const p = await pedidos.criar(pedido());
        await avisos.criarVarios([aviso(gil.codigo, "periodo_para_aprovar", p.codigo), aviso(gil.codigo, "capacitacao_nova", null)]);
        await avisos.marcarLidos(gil.codigo);
        await avisos.apagarLidosAntes(gil.codigo, new Date(Date.now() + 60000));
        expect((await avisos.listarDoUsuario(gil.codigo)).map((a) => a.tipo)).toEqual(["periodo_para_aprovar"]);
    });
}
