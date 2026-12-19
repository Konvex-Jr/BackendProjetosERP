import Usuario from "../../source/domain/entity/Usuario";
import GoogleAgendaSimulada from "../../source/infra/google/GoogleAgendaSimulada";
import { GoogleAgendaIndisponivel } from "../../source/infra/google/criarGoogleAgenda";
import GerirAgenda from "../../source/useCases/agenda/GerirAgenda";
import { esquecerTodosAcessos } from "../../source/useCases/google/acessoGoogle";
import { criarContexto } from "../fixtures";
import { comPapel } from "../papel";
import { subirServidor } from "./servidorTeste";

const CHAVE = Buffer.alloc(32, 7).toString("base64");
const VARIAVEIS = ["GOOGLE_CHAVE_TOKENS", "APP_URL", "EMAIL_DOMINIO"] as const;
const PERIODO = "de=2026-12-01&ate=2026-12-31";

/** Sessão 34b: leitura dos eventos do Google na agenda (B5). */
describe("Agenda com Google (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let google: GoogleAgendaSimulada;
    let gestora: Usuario;
    let bia: Usuario;
    const antes: Record<string, string | undefined> = {};

    beforeAll(() => {
        for (const v of VARIAVEIS) antes[v] = process.env[v];
        process.env.GOOGLE_CHAVE_TOKENS = CHAVE;
        process.env.APP_URL = "https://erp.exemplo.test/";
        process.env.EMAIL_DOMINIO = "konvex.com.br";
    });

    afterAll(() => {
        for (const v of VARIAVEIS) {
            if (antes[v] === undefined) delete process.env[v];
            else process.env[v] = antes[v];
        }
    });

    beforeEach(async () => {
        esquecerTodosAcessos();
        ctx = await criarContexto();
        google = new GoogleAgendaSimulada("http://api.test/google/retorno");
        ctx.factory.googleAgenda = google;
        const usuarios = ctx.factory.criarUsuarioRepository();
        gestora = comPapel(new Usuario("Gina", "gina@konvex.com.br", true, "x", ctx.senioridade, "usr-gina"), "diretor");
        bia = comPapel(new Usuario("Bia", "bia@konvex.com.br", true, "x", ctx.senioridade, "usr-bia"), "membro");
        await usuarios.criar(gestora);
        await usuarios.criar(bia);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    /** Conecta a conta Google da pessoa pelo mesmo caminho da tela (consentimento e retorno). */
    const conectar = async (usuario: Usuario) => {
        const r = await servidor.chamar("post", "/google/conectar", { usuario, corpo: {} });
        const estado = new URL(r.corpo.url).searchParams.get("state")!;
        const volta = await fetch(
            `${servidor.base}/google/retorno?${new URLSearchParams({ state: estado, code: `sim:${usuario.email}` })}`,
            {
                redirect: "manual",
            },
        );
        expect(volta.headers.get("location")).toContain("google=ok");
    };
    const evento = (id: string, resumo: string, extra: Record<string, unknown> = {}) => ({
        id,
        status: "confirmed",
        summary: resumo,
        htmlLink: `https://calendar.google.com/event?eid=${id}`,
        start: { dateTime: "2026-12-10T17:00:00Z" },
        end: { dateTime: "2026-12-10T18:00:00Z" },
        ...extra,
    });
    const ler = (usuario: Usuario, consulta = PERIODO) => servidor.chamar("get", `/agenda/google?${consulta}`, { usuario });

    it("bordas do período em São Paulo: 22h do último dia, 21h e 00h30 do primeiro, dia inteiro só do primeiro", async () => {
        await conectar(gestora);
        const hora = (id: string, inicio: string, fim: string) => evento(id, id, { start: { dateTime: inicio }, end: { dateTime: fim } });
        google.eventosDe(gestora.email).push(
            hora("fim", "2027-01-01T01:00:00Z", "2027-01-01T02:00:00Z"), // 22h de 31/12 em São Paulo
            hora("depois", "2027-01-01T03:00:00Z", "2027-01-01T04:00:00Z"), // 00h de 01/01: fora
            hora("inicio21", "2026-12-01T00:00:00Z", "2026-12-01T01:00:00Z"), // 21h de 30/11: fora
            hora("inicio00h30", "2026-12-01T03:30:00Z", "2026-12-01T04:00:00Z"), // 00h30 de 01/12
            hora("noite", "2026-12-02T00:00:00Z", "2026-12-02T01:00:00Z"), // 21h de 01/12
            evento("diaInteiro", "diaInteiro", { start: { date: "2026-12-01" }, end: { date: "2026-12-02" } }),
        );
        const r = await ler(gestora, "de=2026-12-01&ate=2026-12-31");
        expect(r.corpo.situacao).toBe("ok");
        expect(r.corpo.itens.map((i: any) => `${i.id}@${i.data}`).sort()).toEqual(
            ["diaInteiro@2026-12-01", "fim@2026-12-31", "inicio00h30@2026-12-01", "noite@2026-12-01"].sort(),
        );
    });

    it("sem login: 401", async () => {
        expect((await servidor.chamar("get", `/agenda/google?${PERIODO}`)).status).toBe(401);
    });

    it("sem conectar: desconectado, itens vazios", async () => {
        const r = await ler(gestora);
        expect([r.status, r.corpo]).toEqual([200, { situacao: "desconectado", itens: [], cortado: false }]);
    });

    it("Google desligado: indisponivel", async () => {
        ctx.factory.googleAgenda = new GoogleAgendaIndisponivel();
        const r = await ler(gestora);
        expect([r.status, r.corpo.situacao, r.corpo.itens]).toEqual([200, "indisponivel", []]);
    });

    it("própria agenda: título e link; evento criado pelo ERP não vem", async () => {
        await conectar(gestora);
        google
            .eventosDe(gestora.email)
            .push(evento("a1", "Dentista"), evento("a2", "Reunião do ERP", { extendedProperties: { private: { erpReuniao: "r-1" } } }));
        const r = await ler(gestora);
        expect(r.status).toBe(200);
        expect(r.corpo.situacao).toBe("ok");
        expect(r.corpo.cortado).toBe(false);
        expect(r.corpo.itens).toEqual([
            {
                tipo: "google",
                id: "a1",
                titulo: "Dentista",
                data: "2026-12-10",
                hora: "14:00",
                duracaoMinutos: 60,
                diaInteiro: false,
                link: "https://calendar.google.com/event?eid=a1",
            },
        ]);
        expect(JSON.stringify(r.corpo)).not.toContain(gestora.email);
    });

    describe("agenda de outra pessoa", () => {
        const olharBia = () => ler(gestora, `${PERIODO}&pessoa=${bia.codigo}`);

        beforeEach(async () => {
            await conectar(gestora);
            google.eventosDe(bia.email).push(evento("b1", "Consulta"));
        });

        it("compartilhamento ocupado: sem título e sem link", async () => {
            google.compartilhamento.set(bia.email, "ocupado");
            const r = await olharBia();
            expect(r.corpo.situacao).toBe("ok");
            expect(r.corpo.itens).toHaveLength(1);
            expect(r.corpo.itens[0]).toMatchObject({ titulo: null, link: null, data: "2026-12-10" });
            expect(JSON.stringify(r.corpo)).not.toContain("Consulta");
        });

        it("compartilhamento detalhes: título, mas nunca o link", async () => {
            google.compartilhamento.set(bia.email, "detalhes");
            const r = await olharBia();
            expect(r.corpo.itens[0]).toMatchObject({ titulo: "Consulta", link: null });
        });

        it("compartilhamento nada: sem_acesso", async () => {
            google.compartilhamento.set(bia.email, "nada");
            const r = await olharBia();
            expect([r.status, r.corpo]).toEqual([200, { situacao: "sem_acesso", itens: [], cortado: false }]);
        });

        it("usa a chave de quem olha; a Bia não precisa estar conectada", async () => {
            expect(await ctx.factory.criarGoogleContaRepository().buscar(bia.codigo)).toBeNull();
            google.compartilhamento.set(bia.email, "detalhes");
            expect((await olharBia()).corpo.situacao).toBe("ok");
        });

        it("quem olha desconectado: desconectado, mesmo com a Bia conectada", async () => {
            await conectar(bia);
            esquecerTodosAcessos();
            await ctx.factory.criarGoogleContaRepository().apagar(gestora.codigo);
            const r = await olharBia();
            expect([r.corpo.situacao, r.corpo.itens]).toEqual(["desconectado", []]);
        });
    });

    it("membro pedindo a agenda de outro: 403 com a mensagem do GET /agenda", async () => {
        await conectar(bia);
        const esperado = await servidor.chamar("get", `/agenda?${PERIODO}&pessoa=${gestora.codigo}`, { usuario: bia });
        const r = await ler(bia, `${PERIODO}&pessoa=${gestora.codigo}`);
        expect(r.status).toBe(403);
        expect(r.corpo).toEqual(esperado.corpo);
    });

    it("pessoa que não existe: 404 como no GET /agenda", async () => {
        const esperado = await servidor.chamar("get", `/agenda?${PERIODO}&pessoa=nao-existe`, { usuario: gestora });
        const r = await ler(gestora, `${PERIODO}&pessoa=nao-existe`);
        expect([r.status, r.corpo]).toEqual([esperado.status, esperado.corpo]);
        expect(r.status).toBe(404);
    });

    it("período de 63 dias: 400 AGENDA_PERIODO_INVALIDO; sem datas também", async () => {
        const r = await ler(gestora, "de=2026-12-01&ate=2027-02-02");
        expect([r.status, r.corpo.codigo]).toEqual([400, "AGENDA_PERIODO_INVALIDO"]);
        expect((await ler(gestora, "de=2026-12-01")).status).toBe(400);
    });

    it("Google pede reconectar: situacao reconectar, conta marcada, chave esquecida", async () => {
        await conectar(gestora);
        google.proximaFalha = "reconectar";
        const r = await ler(gestora);
        expect([r.status, r.corpo]).toEqual([200, { situacao: "reconectar", itens: [], cortado: false }]);
        expect((await ctx.factory.criarGoogleContaRepository().buscar(gestora.codigo))!.precisaReconectar).toBe(true);
        // A próxima leitura já nem chama o Google.
        expect((await ler(gestora)).corpo.situacao).toBe("reconectar");
    });

    it("falha do Google: falhou, 200, sem texto do Google", async () => {
        await conectar(gestora);
        google.proximaFalha = "falhou";
        const r = await ler(gestora);
        expect([r.status, r.corpo]).toEqual([200, { situacao: "falhou", itens: [], cortado: false }]);
        expect((await ler(gestora)).corpo.situacao).toBe("ok");
    });

    it("exceção qualquer da porta: falhou", async () => {
        await conectar(gestora);
        google.listar = async () => {
            throw new Error("segredo do Google: token abc");
        };
        const r = await ler(gestora);
        expect([r.status, r.corpo]).toEqual([200, { situacao: "falhou", itens: [], cortado: false }]);
        expect(JSON.stringify(r.corpo)).not.toContain("segredo");
    });

    it("demora acima do limite: falhou (limite curto no caso de uso)", async () => {
        await conectar(gestora);
        google.atrasoMs = 200;
        const resposta = await new GerirAgenda(ctx.factory, { limiteGoogleMs: 50 }).google(
            gestora,
            new Date("2026-12-01T00:00:00Z"),
            new Date("2026-12-31T00:00:00Z"),
        );
        expect(resposta).toEqual({ situacao: "falhou", itens: [], cortado: false });
    });

    it("o limite padrão é de 8 s", async () => {
        await conectar(gestora);
        let recebido = 0;
        const original = google.listar.bind(google);
        google.listar = async (...a: Parameters<typeof original>) => {
            recebido = a[4];
            return original(...a);
        };
        await ler(gestora);
        // O que chega ao Google é o que resta do prazo: alguns milissegundos já passaram entre marcar o prazo e
        // chamar. Comparar com 8000 exatos falhava de vez em quando (7999).
        expect(recebido).toBeGreaterThan(7500);
        expect(recebido).toBeLessThanOrEqual(8000);
    });
});
