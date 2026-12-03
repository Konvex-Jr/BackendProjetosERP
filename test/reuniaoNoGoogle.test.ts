import Reuniao from "../source/domain/entity/Reuniao";
import { eventoDaReuniao, mudancaAvisavel } from "../source/useCases/agenda/reuniaoNoGoogle";

const base = () =>
    new Reuniao({
        codigo: "6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7",
        titulo: "Alinhamento",
        data: new Date("2026-12-10T00:00:00Z"),
        hora: "23:30",
        duracaoMinutos: 45,
        criadoPor: { codigo: "ana", nome: "Ana" },
        participantes: [
            { codigo: "ana", nome: "Ana", email: "Ana@Konvex.com.br" },
            { codigo: "bia", nome: "Bia", email: "BIA@konvex.com.br" },
            { codigo: "bia2", nome: "Bia de novo", email: "bia@konvex.com.br" },
            { codigo: "cid", nome: "Cid", email: "ana@konvex.com.br" },
        ],
    });

/** Sessão 34b: estado no Google da reunião e o evento montado a partir dela (B6). */
describe("reunião no Google", () => {
    it("googleEstado: padrão nunca, aceita os três e recusa outro valor com 400", () => {
        expect(base().googleEstado).toBe("nunca");
        for (const estado of ["nunca", "em_dia", "pendente"] as const)
            expect(base().com({ googleEstado: estado }).googleEstado).toBe(estado);
        expect(() => base().com({ googleEstado: "gravada" as any })).toThrow(
            expect.objectContaining({ codigo: "GOOGLE_ESTADO_REUNIAO_INVALIDO", codigoHttp: 400 }),
        );
    });

    it("com() mantém o estado", () => {
        expect(base().com({ googleEstado: "em_dia" }).com({ titulo: "x" }).googleEstado).toBe("em_dia");
    });

    it("evento: id sem hifens, fim pela duração, convidados em minúsculas, sem repetir e sem quem criou", () => {
        const e = eventoDaReuniao(base());
        expect(e.id).toBe("6f1c2a3b4d5e4f608a7192b3c4d5e6f7");
        expect(e.inicio.toISOString()).toBe("2026-12-11T02:30:00.000Z");
        expect(e.fim.toISOString()).toBe("2026-12-11T03:15:00.000Z");
        expect(e.convidados).toEqual(["bia@konvex.com.br"]);
        expect(e.erpReuniao).toBe(base().codigo);
    });

    it("avisar só quando muda data, hora, duração, local ou participantes", () => {
        const r = base();
        expect(mudancaAvisavel(r, r.com({ titulo: "x", descricao: "y" }))).toBe(false);
        expect(mudancaAvisavel(r, r.com({ participantes: [...r.participantes].reverse() }))).toBe(false);
        expect(mudancaAvisavel(r, r.com({ data: new Date("2026-12-11T00:00:00Z") }))).toBe(true);
        expect(mudancaAvisavel(r, r.com({ hora: "10:00" }))).toBe(true);
        expect(mudancaAvisavel(r, r.com({ duracaoMinutos: 60 }))).toBe(true);
        expect(mudancaAvisavel(r, r.com({ local: "Sala" }))).toBe(true);
        expect(mudancaAvisavel(r, r.com({ participantes: r.participantes.slice(0, 2) }))).toBe(true);
    });
});
