import Usuario from "../../source/domain/entity/Usuario";
import GoogleAgendaSimulada from "../../source/infra/google/GoogleAgendaSimulada";
import { GoogleAgendaIndisponivel } from "../../source/infra/google/criarGoogleAgenda";
import { idDoEvento } from "../../source/infra/google/eventoGoogle";
import GerirAgenda from "../../source/useCases/agenda/GerirAgenda";
import { esquecerTodosAcessos } from "../../source/useCases/google/acessoGoogle";
import { criarContexto } from "../fixtures";
import { comPapel } from "../papel";
import { subirServidor } from "./servidorTeste";

const CHAVE = Buffer.alloc(32, 7).toString("base64");
const VARIAVEIS = ["GOOGLE_CHAVE_TOKENS", "APP_URL", "EMAIL_DOMINIO"] as const;

/** Sessão 34b: reunião do ERP gravada no Google Agenda de quem criou (B6). */
describe("Reuniões no Google Agenda (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let google: GoogleAgendaSimulada;
    let gestora: Usuario;
    let bia: Usuario;
    let caio: Usuario;
    let dani: Usuario;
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
        const pessoa = async (nome: string, email: string, codigo: string, papel: "diretor" | "membro") => {
            const u = comPapel(new Usuario(nome, email, true, "x", ctx.senioridade, codigo), papel);
            await usuarios.criar(u);
            return u;
        };
        gestora = await pessoa("Gina", "gina@konvex.com.br", "usr-gina", "diretor");
        bia = await pessoa("Bia", "bia@konvex.com.br", "usr-bia", "membro");
        caio = await pessoa("Caio", "Caio@Konvex.com.br", "usr-caio", "membro");
        dani = await pessoa("Dani", "dani@konvex.com.br", "usr-dani", "membro");
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const conectar = async (usuario: Usuario) => {
        const r = await servidor.chamar("post", "/google/conectar", { usuario, corpo: {} });
        const estado = new URL(r.corpo.url).searchParams.get("state")!;
        const volta = await fetch(
            `${servidor.base}/google/retorno?${new URLSearchParams({ state: estado, code: `sim:${usuario.email.toLowerCase()}` })}`,
            { redirect: "manual" },
        );
        expect(volta.headers.get("location")).toContain("google=ok");
    };
    const desconectar = async (usuario: Usuario) => {
        expect((await servidor.chamar("delete", "/google/conexao", { usuario })).status).toBeLessThan(300);
    };
    const corpo = (extra: Record<string, unknown> = {}) => ({
        titulo: "Alinhamento",
        descricao: "Pauta",
        data: "2026-12-10",
        hora: "23:30",
        duracaoMinutos: 60,
        local: "Sala 2",
        participantes: ["usr-caio", "usr-bia"],
        ...extra,
    });
    const criar = (usuario: Usuario, extra: Record<string, unknown> = {}) =>
        servidor.chamar("post", "/reunioes", { usuario, corpo: corpo(extra) });
    const editar = (usuario: Usuario, codigo: string, mudancas: Record<string, unknown>) =>
        servidor.chamar("put", `/reunioes/${codigo}`, { usuario, corpo: mudancas });
    const excluir = (usuario: Usuario, codigo: string) => servidor.chamar("delete", `/reunioes/${codigo}`, { usuario });
    const regravar = (usuario: Usuario, codigo: string) => servidor.chamar("post", `/reunioes/${codigo}/google`, { usuario });
    const ficha = (usuario: Usuario, codigo: string) => servidor.chamar("get", `/reunioes/${codigo}`, { usuario });
    /** Conta as chamadas de gravação e exclusão feitas à simulada. */
    const contarChamadas = () => {
        const contagem = { gravar: 0, excluir: 0, chaves: [] as string[] };
        const gravar = google.gravar.bind(google);
        const excluirOriginal = google.excluir.bind(google);
        google.gravar = async (...a: Parameters<typeof gravar>) => {
            contagem.gravar++;
            contagem.chaves.push(a[0]);
            return gravar(...a);
        };
        google.excluir = async (...a: Parameters<typeof excluirOriginal>) => {
            contagem.excluir++;
            contagem.chaves.push(a[0]);
            return excluirOriginal(...a);
        };
        return contagem;
    };

    it("criadora conectada cria: gravada, em_dia; evento com id sem hifens, convidados, início e fim certos e convite", async () => {
        await conectar(bia);
        const r = await criar(bia);
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({ titulo: "Alinhamento", google: "gravada", googleEstado: "em_dia" });
        const eventos = google.eventosDe(bia.email);
        expect(eventos).toHaveLength(1);
        const e = eventos[0];
        expect(e.id).toBe(idDoEvento(r.corpo.codigo));
        expect(e.id).not.toContain("-");
        expect(e.summary).toBe("Alinhamento");
        expect(e.description).toBe("Pauta");
        expect(e.location).toBe("Sala 2");
        // 23:30 de 10/12 em São Paulo = 02:30 UTC de 11/12; 60 min depois.
        expect(e.start).toEqual({ dateTime: "2026-12-11T02:30:00.000Z" });
        expect(e.end).toEqual({ dateTime: "2026-12-11T03:30:00.000Z" });
        expect(e.attendees).toEqual([{ email: "caio@konvex.com.br" }]);
        expect(e.extendedProperties).toEqual({ private: { erpReuniao: r.corpo.codigo } });
        expect(google.ultimoAvisar).toBe(true);
        expect((await ficha(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia" });
    });

    it("criador sem conexão: sem_conexao; conecta e edita uma 'nunca' sem chamar o Google; o POST grava", async () => {
        const r = await criar(bia);
        expect(r.corpo).toMatchObject({ google: "sem_conexao", googleEstado: "nunca" });
        await conectar(bia);
        const chamadas = contarChamadas();
        const e = await editar(bia, r.corpo.codigo, { titulo: "Outro" });
        expect(e.status).toBe(200);
        expect(e.corpo).toMatchObject({ titulo: "Outro", google: "nao_gravada", googleEstado: "nunca" });
        expect(chamadas.gravar).toBe(0);
        expect(google.eventosDe(bia.email)).toHaveLength(0);
        expect((await ficha(bia, r.corpo.codigo)).corpo.google).toBe("nao_gravada");

        const g = await regravar(bia, r.corpo.codigo);
        expect(g.status).toBe(200);
        expect(g.corpo).toMatchObject({ titulo: "Outro", google: "gravada", googleEstado: "em_dia" });
        expect(google.eventosDe(bia.email)[0].summary).toBe("Outro");
        expect(google.ultimoAvisar).toBe(true);
    });

    it("POST .../google com a criadora desconectada: sem_conexao e nada muda", async () => {
        const r = await criar(bia);
        const g = await regravar(bia, r.corpo.codigo);
        expect(g.corpo).toMatchObject({ google: "sem_conexao", googleEstado: "nunca" });
    });

    it("editar só a descrição não avisa; mudar a hora avisa", async () => {
        await conectar(bia);
        const r = await criar(bia);
        await editar(bia, r.corpo.codigo, { descricao: "Nova pauta" });
        expect(google.ultimoAvisar).toBe(false);
        expect(google.eventosDe(bia.email)[0].description).toBe("Nova pauta");
        await editar(bia, r.corpo.codigo, { hora: "10:00" });
        expect(google.ultimoAvisar).toBe(true);
        await editar(bia, r.corpo.codigo, { titulo: "Só o título" });
        expect(google.ultimoAvisar).toBe(false);
        await editar(bia, r.corpo.codigo, { participantes: ["usr-dani"] });
        expect(google.ultimoAvisar).toBe(true);
        expect(google.eventosDe(bia.email)[0].attendees).toEqual([{ email: "dani@konvex.com.br" }]);
        for (const mudanca of [{ data: "2026-12-11" }, { duracaoMinutos: 30 }, { local: "Sala 3" }]) {
            await editar(bia, r.corpo.codigo, { descricao: "x" });
            expect(google.ultimoAvisar).toBe(false);
            await editar(bia, r.corpo.codigo, mudanca);
            expect(google.ultimoAvisar).toBe(true);
        }
    });

    it("gestão edita reunião da Bia: evento alterado na agenda da Bia, com a chave dela", async () => {
        await conectar(bia);
        await conectar(gestora);
        const r = await criar(bia);
        const chamadas = contarChamadas();
        const e = await editar(gestora, r.corpo.codigo, { titulo: "Pela gestão" });
        expect(e.corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia" });
        expect(google.eventosDe(bia.email)[0].summary).toBe("Pela gestão");
        expect(google.eventosDe(gestora.email)).toHaveLength(0);
        expect(chamadas.chaves).toEqual([`acesso:${bia.email}`]);

        const x = await excluir(gestora, r.corpo.codigo);
        expect([x.status, x.corpo]).toEqual([200, { google: "excluida" }]);
        expect(google.eventosDe(bia.email)).toHaveLength(0);
        expect(chamadas.chaves).toEqual([`acesso:${bia.email}`, `acesso:${bia.email}`]);
    });

    it("gestão grava pelo POST a reunião da Bia na agenda da Bia", async () => {
        const r = await criar(bia);
        await conectar(bia);
        await conectar(gestora);
        const g = await regravar(gestora, r.corpo.codigo);
        expect(g.corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia", podeAlterar: true });
        expect(google.eventosDe(bia.email)).toHaveLength(1);
        expect(google.eventosDe(gestora.email)).toHaveLength(0);
    });

    it("gestão conectada edita reunião em_dia da Bia desconectada: sem_conexao e pendente, sem usar a chave da gestora", async () => {
        await conectar(bia);
        const r = await criar(bia);
        await desconectar(bia);
        await conectar(gestora);
        const chamadas = contarChamadas();
        const e = await editar(gestora, r.corpo.codigo, { titulo: "x" });
        expect(e.corpo).toMatchObject({ google: "sem_conexao", googleEstado: "pendente" });
        expect(chamadas.gravar).toBe(0);
    });

    it("falha na criação: 200, falhou, reunião existe e fica 'nunca'", async () => {
        await conectar(bia);
        google.proximaFalha = "falhou";
        const r = await criar(bia);
        expect(r.status).toBe(200);
        expect(r.corpo).toMatchObject({ titulo: "Alinhamento", google: "falhou", googleEstado: "nunca" });
        expect((await ficha(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "nao_gravada", googleEstado: "nunca" });
    });

    it("falha na edição de uma em_dia: pendente; novo POST: em_dia", async () => {
        await conectar(bia);
        const r = await criar(bia);
        google.proximaFalha = "falhou";
        const e = await editar(bia, r.corpo.codigo, { titulo: "Mudou" });
        expect(e.status).toBe(200);
        expect(e.corpo).toMatchObject({ titulo: "Mudou", google: "falhou", googleEstado: "pendente" });
        expect((await ficha(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "falhou", googleEstado: "pendente" });
        expect(google.eventosDe(bia.email)[0].summary).toBe("Alinhamento");

        // Edição de uma pendente também tenta.
        const e2 = await editar(bia, r.corpo.codigo, { descricao: "d" });
        expect(e2.corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia" });

        google.proximaFalha = "falhou";
        await editar(bia, r.corpo.codigo, { titulo: "De novo" });
        const g = await regravar(bia, r.corpo.codigo);
        expect(g.corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia" });
        expect(google.eventosDe(bia.email)[0].summary).toBe("De novo");
    });

    it("POST que falha numa 'nunca' continua 'nunca'; numa em_dia vira pendente", async () => {
        const r = await criar(bia);
        await conectar(bia);
        google.proximaFalha = "falhou";
        expect((await regravar(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "falhou", googleEstado: "nunca" });
        await regravar(bia, r.corpo.codigo);
        google.proximaFalha = "falhou";
        expect((await regravar(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "falhou", googleEstado: "pendente" });
    });

    it("Google pede reconectar na edição: reunião salva, falhou, conta da criadora marcada", async () => {
        await conectar(bia);
        await conectar(gestora);
        const r = await criar(bia);
        google.proximaFalha = "reconectar";
        const e = await editar(gestora, r.corpo.codigo, { titulo: "Salva" });
        expect(e.status).toBe(200);
        expect(e.corpo).toMatchObject({ titulo: "Salva", google: "falhou", googleEstado: "pendente" });
        const contas = ctx.factory.criarGoogleContaRepository();
        expect((await contas.buscar(bia.codigo))!.precisaReconectar).toBe(true);
        expect((await contas.buscar(gestora.codigo))!.precisaReconectar).toBe(false);
        // Depois, sem chave: nada é chamado.
        expect((await editar(bia, r.corpo.codigo, { titulo: "Outra" })).corpo).toMatchObject({
            google: "sem_conexao",
            googleEstado: "pendente",
        });
        expect((await ficha(bia, r.corpo.codigo)).corpo.google).toBe("falhou");
    });

    it("criadora desconecta e edita uma em_dia: sem_conexao, e o evento desatualizado fica pendente", async () => {
        await conectar(bia);
        const r = await criar(bia);
        await desconectar(bia);
        const e = await editar(bia, r.corpo.codigo, { titulo: "x" });
        expect(e.corpo).toMatchObject({ titulo: "x", google: "sem_conexao", googleEstado: "pendente" });
        expect((await ficha(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "falhou", googleEstado: "pendente" });
        // Conectando de novo, gravar pela ficha põe o evento em dia.
        await conectar(bia);
        expect((await regravar(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "gravada", googleEstado: "em_dia" });
        expect(google.eventosDe(bia.email)[0].summary).toBe("x");
    });

    it("criadora desconectada excluindo reunião em_dia: sem_conexao (o evento fica no Google)", async () => {
        await conectar(bia);
        const r = await criar(bia);
        await desconectar(bia);
        expect((await excluir(bia, r.corpo.codigo)).corpo).toEqual({ google: "sem_conexao" });
        expect(google.eventosDe(bia.email)).toHaveLength(1);
    });

    it("chave recusada ao criar: nada foi gravado, a reunião segue 'nunca'", async () => {
        await conectar(bia);
        await criar(bia); // deixa a chave de acesso guardada: a falha seguinte cai na gravação
        google.proximaFalha = "reconectar";
        const r = await criar(bia, { titulo: "Outra" });
        expect(r.corpo).toMatchObject({ google: "falhou", googleEstado: "nunca" });
    });

    it("convidado conectado e gestão olhando a criadora não veem a reunião de novo como item do Google", async () => {
        await conectar(bia);
        const r = await criar(bia);
        const id = idDoEvento(r.corpo.codigo);
        // A cópia na agenda do convidado vem sem a marca particular de quem criou.
        const copia = google.eventosDe(caio.email).find((e) => e.id === id)!;
        expect(copia.extendedProperties).toBeUndefined();
        await conectar(caio);
        await conectar(gestora);
        const periodo = "de=2026-12-01&ate=2026-12-31";
        const doCaio = await servidor.chamar("get", `/agenda/google?${periodo}`, { usuario: caio });
        expect([doCaio.corpo.situacao, doCaio.corpo.itens]).toEqual(["ok", []]);
        const daBia = await servidor.chamar("get", `/agenda/google?${periodo}&pessoa=${bia.codigo}`, { usuario: gestora });
        expect([daBia.corpo.situacao, daBia.corpo.itens]).toEqual(["ok", []]);
        // Evento que não é do ERP continua aparecendo.
        google.eventosDe(caio.email).push({
            id: "outro",
            status: "confirmed",
            summary: "Dentista",
            start: { dateTime: "2026-12-11T13:00:00Z" },
            end: { dateTime: "2026-12-11T14:00:00Z" },
        });
        const depois = await servidor.chamar("get", `/agenda/google?${periodo}`, { usuario: caio });
        expect(depois.corpo.itens.map((i: { id: string }) => i.id)).toEqual(["outro"]);
    });

    it("e-mail de login gravado com maiúsculas: editar o cadastro sem trocar o e-mail mantém a conta Google", async () => {
        await conectar(caio);
        const r = await servidor.chamar("put", `/usuarios/${caio.codigo}`, { usuario: gestora, corpo: { nome: "Caio Novo" } });
        expect(r.status).toBe(200);
        expect(await ctx.factory.criarGoogleContaRepository().buscar(caio.codigo)).not.toBeNull();
        expect(google.revogados).toEqual([]);
    });

    it("excluir em_dia: 200 excluida e o evento some", async () => {
        await conectar(bia);
        const r = await criar(bia);
        const x = await excluir(bia, r.corpo.codigo);
        expect([x.status, x.corpo]).toEqual([200, { google: "excluida" }]);
        expect(google.eventosDe(bia.email)).toHaveLength(0);
        expect(google.ultimoAvisar).toBe(true);
        expect((await ficha(bia, r.corpo.codigo)).status).toBe(404);
    });

    it("excluir com falha no Google: 200 falhou e a reunião saiu do ERP", async () => {
        await conectar(bia);
        const r = await criar(bia);
        google.proximaFalha = "falhou";
        const x = await excluir(bia, r.corpo.codigo);
        expect([x.status, x.corpo]).toEqual([200, { google: "falhou" }]);
        expect((await ficha(bia, r.corpo.codigo)).status).toBe(404);
        expect(google.eventosDe(bia.email)).toHaveLength(1);
    });

    it("excluir 'nunca': nao_gravada, Google não chamado; em_dia com criadora desconectada: sem_conexao", async () => {
        const r = await criar(bia);
        await conectar(bia);
        const chamadas = contarChamadas();
        expect((await excluir(bia, r.corpo.codigo)).corpo).toEqual({ google: "nao_gravada" });
        expect(chamadas.excluir).toBe(0);

        const r2 = await criar(bia);
        await desconectar(bia);
        expect((await excluir(bia, r2.corpo.codigo)).corpo).toEqual({ google: "sem_conexao" });
        expect(chamadas.excluir).toBe(0);
    });

    it("Google desligado: indisponivel em criar, ficha, editar, POST e excluir", async () => {
        ctx.factory.googleAgenda = new GoogleAgendaIndisponivel();
        const r = await criar(bia);
        expect(r.corpo).toMatchObject({ google: "indisponivel", googleEstado: "nunca" });
        expect((await ficha(bia, r.corpo.codigo)).corpo.google).toBe("indisponivel");
        expect((await editar(bia, r.corpo.codigo, { titulo: "x" })).corpo.google).toBe("indisponivel");
        expect((await regravar(bia, r.corpo.codigo)).corpo).toMatchObject({ google: "indisponivel", googleEstado: "nunca" });
        expect((await excluir(bia, r.corpo.codigo)).corpo).toEqual({ google: "nao_gravada" });
    });

    it("Google desligado depois de gravar: editar e excluir respondem indisponivel, e o evento fica pendente", async () => {
        await conectar(bia);
        const r = await criar(bia);
        ctx.factory.googleAgenda = new GoogleAgendaIndisponivel();
        expect((await editar(bia, r.corpo.codigo, { titulo: "x" })).corpo).toMatchObject({
            google: "indisponivel",
            googleEstado: "pendente",
        });
        expect((await excluir(bia, r.corpo.codigo)).corpo).toEqual({ google: "indisponivel" });
    });

    it("POST .../google: quem vê sem poder alterar = 403; quem não vê = 404; sem login = 401", async () => {
        await conectar(bia);
        const r = await criar(bia);
        const proibido = await regravar(caio, r.corpo.codigo);
        expect(proibido.status).toBe(403);
        expect(proibido.corpo.message).toBe("Só quem criou a reunião ou a gestão pode alterá-la ou excluí-la.");
        expect((await regravar(dani, r.corpo.codigo)).status).toBe(404);
        expect((await regravar(bia, "nao-existe")).status).toBe(404);
        expect((await servidor.chamar("post", `/reunioes/${r.corpo.codigo}/google`)).status).toBe(401);
    });

    it("exceção qualquer da porta em criar, editar e excluir: resposta normal com falhou, sem o texto", async () => {
        await conectar(bia);
        const bomba = async () => {
            throw new Error("segredo do Google: token abc");
        };
        google.gravar = bomba;
        google.excluir = bomba;
        const r = await criar(bia);
        // O pedido saiu e não se sabe se chegou: pendente, para a exclusão tentar apagar.
        expect([r.status, r.corpo.google, r.corpo.googleEstado]).toEqual([200, "falhou", "pendente"]);
        expect(JSON.stringify(r.corpo)).not.toContain("segredo");

        await ctx.factory.criarReuniaoRepository().definirGoogleEstado(r.corpo.codigo, "em_dia");
        const e = await editar(bia, r.corpo.codigo, { titulo: "Salva" });
        expect([e.status, e.corpo.titulo, e.corpo.google, e.corpo.googleEstado]).toEqual([200, "Salva", "falhou", "pendente"]);
        expect(JSON.stringify(e.corpo)).not.toContain("segredo");

        const x = await excluir(bia, r.corpo.codigo);
        expect([x.status, x.corpo]).toEqual([200, { google: "falhou" }]);
        expect((await ficha(bia, r.corpo.codigo)).status).toBe(404);
    });

    it("a ficha nunca chama o Google, em nenhum estado", async () => {
        await conectar(bia);
        const r = await criar(bia);
        let chamadas = 0;
        for (const metodo of ["gravar", "excluir", "listar", "renovar"] as const) {
            const original = (google as any)[metodo].bind(google);
            (google as any)[metodo] = async (...a: unknown[]) => {
                chamadas++;
                return original(...a);
            };
        }
        esquecerTodosAcessos();
        const repo = ctx.factory.criarReuniaoRepository();
        for (const estado of ["em_dia", "pendente", "nunca"] as const) {
            await repo.definirGoogleEstado(r.corpo.codigo, estado);
            expect((await ficha(bia, r.corpo.codigo)).status).toBe(200);
            expect((await ficha(gestora, r.corpo.codigo)).status).toBe(200);
        }
        expect(chamadas).toBe(0);
    });

    it("ficha 'nunca' pela situação de quem criou: conectado, reconectar, sem conta", async () => {
        const r = await criar(bia);
        await conectar(bia);
        expect((await ficha(gestora, r.corpo.codigo)).corpo.google).toBe("nao_gravada");
        await ctx.factory.criarGoogleContaRepository().marcarReconectar(bia.codigo);
        expect((await ficha(gestora, r.corpo.codigo)).corpo.google).toBe("sem_conexao");
        // A conexão da gestora não conta: a reunião é da Bia.
        await conectar(gestora);
        expect((await ficha(gestora, r.corpo.codigo)).corpo.google).toBe("sem_conexao");
    });

    it("nenhuma resposta de reunião leva chave do Google", async () => {
        await conectar(bia);
        const r = await criar(bia);
        const respostas = [
            r,
            await ficha(bia, r.corpo.codigo),
            await editar(bia, r.corpo.codigo, { titulo: "x" }),
            await regravar(bia, r.corpo.codigo),
            await excluir(bia, r.corpo.codigo),
        ];
        for (const resposta of respostas) {
            const texto = JSON.stringify(resposta.corpo);
            expect(texto).not.toContain("acesso:");
            expect(texto).not.toContain("refresh:");
        }
    });

    it("gravação acima do limite: falhou, sem esperar (limite curto no caso de uso)", async () => {
        await conectar(bia);
        await criar(bia); // deixa a chave de acesso guardada
        google.atrasoMs = 400;
        const agenda = new GerirAgenda(ctx.factory, { limiteGravacaoMs: 100 });
        const inicio = Date.now();
        const nova = await agenda.criar(bia, {
            titulo: "Lenta",
            data: new Date("2026-12-10T00:00:00Z"),
            hora: "10:00",
            participantes: [],
        });
        expect(Date.now() - inicio).toBeLessThan(350);
        // O pedido saiu e a resposta não veio a tempo: o Google pode ter gravado.
        expect(nova).toMatchObject({ titulo: "Lenta", google: "falhou", googleEstado: "pendente" });
        expect(await ctx.factory.criarReuniaoRepository().buscarPorCodigo(nova.codigo)).not.toBeNull();
        // Se gravou depois do prazo, excluir a reunião apaga o evento, em vez de deixá-lo órfão.
        await new Promise((r) => setTimeout(r, 150));
        google.atrasoMs = 0;
        google.eventosDe(bia.email).push({ id: idDoEvento(nova.codigo), status: "confirmed", summary: "Lenta" });
        expect(await agenda.excluir(bia, nova.codigo)).toEqual({ google: "excluida" });
        expect(google.eventosDe(bia.email).some((e) => e.id === idDoEvento(nova.codigo))).toBe(false);
    });

    it("renovação lenta também conta no limite", async () => {
        await conectar(bia);
        google.atrasoMs = 400;
        const agenda = new GerirAgenda(ctx.factory, { limiteGravacaoMs: 100 });
        const inicio = Date.now();
        const nova = await agenda.criar(bia, { titulo: "Lenta", data: new Date("2026-12-10T00:00:00Z"), hora: "10:00", participantes: [] });
        expect(Date.now() - inicio).toBeLessThan(350);
        expect(nova).toMatchObject({ google: "falhou", googleEstado: "nunca" });
        // Deixa a renovação pendente terminar antes de o caso acabar.
        await new Promise((r) => setTimeout(r, 400));
    });

    it("o limite padrão da gravação é de 5 s no total", async () => {
        await conectar(bia);
        let recebido = 0;
        const original = google.gravar.bind(google);
        google.gravar = async (...a: Parameters<typeof original>) => {
            recebido = a[3];
            return original(...a);
        };
        await criar(bia);
        expect(recebido).toBeGreaterThan(4000);
        expect(recebido).toBeLessThanOrEqual(5000);
    });

    it("Google aceita, mas o estado não grava no banco: falhou com o estado guardado (criar, POST e editar)", async () => {
        await conectar(bia);
        const repo = ctx.factory.criarReuniaoRepository();
        const original = repo.definirGoogleEstado.bind(repo);
        const quebrar = (sim: boolean) => {
            repo.definirGoogleEstado = sim
                ? async () => {
                      throw new Error("banco fora");
                  }
                : original;
        };
        quebrar(true);
        const r = await criar(bia);
        expect([r.status, r.corpo.google, r.corpo.googleEstado]).toEqual([200, "falhou", "nunca"]);
        expect((await repo.buscarPorCodigo(r.corpo.codigo))!.googleEstado).toBe("nunca");

        const g = await regravar(bia, r.corpo.codigo);
        expect([g.status, g.corpo.google, g.corpo.googleEstado]).toEqual([200, "falhou", "nunca"]);

        quebrar(false);
        await original(r.corpo.codigo, "pendente");
        quebrar(true);
        const e = await editar(bia, r.corpo.codigo, { titulo: "Salva" });
        expect([e.status, e.corpo.titulo, e.corpo.google, e.corpo.googleEstado]).toEqual([200, "Salva", "falhou", "pendente"]);
        expect((await repo.buscarPorCodigo(r.corpo.codigo))!.googleEstado).toBe("pendente");
        quebrar(false);
    });
});
