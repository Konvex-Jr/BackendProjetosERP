import { falhaDoGoogle, idDoEvento, itensDoGoogle } from "../source/infra/google/eventoGoogle";

describe("idDoEvento", () => {
    it("tira os hifens e põe em minúsculo", () => {
        expect(idDoEvento("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe("3f2504e04f8941d39a0c0305e82c3301");
    });
});

describe("itensDoGoogle", () => {
    const comHora = {
        id: "a",
        summary: "Alinhamento",
        start: { dateTime: "2026-12-10T23:30:00-03:00" },
        end: { dateTime: "2026-12-11T00:30:00-03:00" },
        htmlLink: "http://g/a",
    };

    it("evento com horário aparece uma vez, no dia de início em São Paulo", () => {
        const itens = itensDoGoogle([comHora], "2026-12-01", "2026-12-31", { propria: true });
        expect(itens).toEqual([
            {
                tipo: "google",
                id: "a",
                titulo: "Alinhamento",
                data: "2026-12-10",
                hora: "23:30",
                duracaoMinutos: 60,
                diaInteiro: false,
                link: "http://g/a",
            },
        ]);
    });

    it("converte instante em UTC para o horário de São Paulo", () => {
        const e = { id: "u", start: { dateTime: "2026-12-11T02:30:00Z" }, end: { dateTime: "2026-12-11T03:00:00Z" } };
        const [item] = itensDoGoogle([e], "2026-12-01", "2026-12-31", { propria: true });
        expect(item).toMatchObject({ data: "2026-12-10", hora: "23:30", duracaoMinutos: 30 });
    });

    it("evento com horário fora do período não aparece", () => {
        expect(itensDoGoogle([comHora], "2026-12-11", "2026-12-20", { propria: true })).toEqual([]);
    });

    it("dia inteiro que começa antes do período aparece em cada dia dentro dele (fim exclusivo)", () => {
        const e = { id: "d", summary: "Viagem", start: { date: "2026-12-10" }, end: { date: "2026-12-13" } };
        const itens = itensDoGoogle([e], "2026-12-11", "2026-12-20", { propria: true });
        expect(itens.map((i) => i.data)).toEqual(["2026-12-11", "2026-12-12"]);
        expect(itens.every((i) => i.diaInteiro && i.hora === null && i.duracaoMinutos === null)).toBe(true);
    });

    it("dia inteiro sem fim ocupa só o dia de início", () => {
        const itens = itensDoGoogle([{ id: "d", start: { date: "2026-12-11" } }], "2026-12-01", "2026-12-31", { propria: true });
        expect(itens.map((i) => i.data)).toEqual(["2026-12-11"]);
    });

    it("cancelado fica de fora", () => {
        expect(itensDoGoogle([{ ...comHora, status: "cancelled" }], "2026-12-01", "2026-12-31", { propria: true })).toEqual([]);
    });

    it("reunião do ERP (erpReuniao) fica de fora", () => {
        const e = { ...comHora, extendedProperties: { private: { erpReuniao: "3f25" } } };
        expect(itensDoGoogle([e], "2026-12-01", "2026-12-31", { propria: true })).toEqual([]);
    });

    it("cópia do convidado, sem a marca, fica de fora pelo identificador", () => {
        const idsDoErp = new Set([comHora.id!]);
        expect(itensDoGoogle([comHora], "2026-12-01", "2026-12-31", { propria: true, idsDoErp })).toEqual([]);
        expect(itensDoGoogle([comHora], "2026-12-01", "2026-12-31", { propria: false, idsDoErp })).toEqual([]);
        expect(itensDoGoogle([comHora], "2026-12-01", "2026-12-31", { propria: true, idsDoErp: new Set(["outro"]) })).toHaveLength(1);
    });

    it("transparente: fica na agenda própria e sai na de outra pessoa; sem o campo, fica", () => {
        const livre = { ...comHora, transparency: "transparent" };
        expect(itensDoGoogle([livre], "2026-12-01", "2026-12-31", { propria: true })).toHaveLength(1);
        expect(itensDoGoogle([livre], "2026-12-01", "2026-12-31", { propria: false })).toHaveLength(0);
        expect(itensDoGoogle([comHora], "2026-12-01", "2026-12-31", { propria: false })).toHaveLength(1);
    });

    it("sem summary o título é null; o link só vem na agenda própria", () => {
        const e = { ...comHora, summary: undefined };
        expect(itensDoGoogle([e], "2026-12-01", "2026-12-31", { propria: true })[0]).toMatchObject({ titulo: null, link: "http://g/a" });
        expect(itensDoGoogle([e], "2026-12-01", "2026-12-31", { propria: false })[0]).toMatchObject({ titulo: null, link: null });
    });
});

describe("falhaDoGoogle", () => {
    const erro403 = (reason: string) => ({ error: { code: 403, errors: [{ reason }] } });

    it("401 pede reconexão", () => {
        expect(falhaDoGoogle(401, null, "propria")).toBe("reconectar");
    });
    it("403 de limite de uso é falha", () => {
        expect(falhaDoGoogle(403, erro403("rateLimitExceeded"), "terceiro")).toBe("falhou");
        expect(falhaDoGoogle(403, erro403("userRateLimitExceeded"), "terceiro")).toBe("falhou");
        expect(falhaDoGoogle(403, erro403("quotaExceeded"), "terceiro")).toBe("falhou");
    });
    it("403 de permissão insuficiente pede reconexão; na agenda de outra pessoa é só falta de acesso", () => {
        expect(falhaDoGoogle(403, erro403("insufficientPermissions"), "propria")).toBe("reconectar");
        expect(falhaDoGoogle(403, erro403("insufficientPermissions"), "gravacao")).toBe("reconectar");
        expect(falhaDoGoogle(403, erro403("insufficientPermissions"), "terceiro")).toBe("sem_acesso");
    });
    it("403 forbidden: sem acesso na agenda de outra pessoa, falha nas demais", () => {
        expect(falhaDoGoogle(403, erro403("forbidden"), "terceiro")).toBe("sem_acesso");
        expect(falhaDoGoogle(403, erro403("forbidden"), "propria")).toBe("falhou");
        expect(falhaDoGoogle(403, erro403("forbidden"), "gravacao")).toBe("falhou");
    });
    it("404 na agenda de outra pessoa é sem acesso", () => {
        expect(falhaDoGoogle(404, null, "terceiro")).toBe("sem_acesso");
        expect(falhaDoGoogle(404, null, "propria")).toBe("falhou");
    });
    it("500 é falha", () => {
        expect(falhaDoGoogle(500, null, "propria")).toBe("falhou");
    });
});
