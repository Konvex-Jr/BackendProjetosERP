import PedidoPeriodo from "../source/domain/entity/PedidoPeriodo";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import { casosDoRepositorioDePedidos } from "./pedidoPeriodoCasos";

describe("pedidos de período em memória", () => {
    casosDoRepositorioDePedidos(async () => new MemoryRepositoryFactory());
});

describe("PedidoPeriodo", () => {
    const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
    const base = { codigoUsuario: "u", area: { codigo: "a", nome: "Pessoas" }, cargo: null };

    test("fim tem de ser depois do início", () => {
        for (const fim of ["2025-03-01", "2025-02-28"]) {
            expect(() => new PedidoPeriodo({ ...base, inicio: dia("2025-03-01"), fim: dia(fim) })).toThrow(
                expect.objectContaining({ codigo: "FIM_NAO_DEPOIS_DO_INICIO" }),
            );
        }
        expect(new PedidoPeriodo({ ...base, inicio: dia("2025-03-01"), fim: dia("2025-03-02") }).pendente).toBe(true);
    });

    test("sem fim não existe pedido (só período já encerrado)", () => {
        expect(() => new PedidoPeriodo({ ...base, inicio: dia("2025-03-01"), fim: null as any })).toThrow(
            expect.objectContaining({ codigo: "FIM_NAO_DEPOIS_DO_INICIO" }),
        );
    });
});
