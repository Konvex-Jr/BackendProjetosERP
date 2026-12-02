import Usuario from "../../source/domain/entity/Usuario";
import StatusPessoa from "../../source/domain/enum/StatusPessoa";
import { diaDeSaoPaulo } from "../../source/domain/service/aniversario";
import { criarContexto } from "../fixtures";
import { subirServidor } from "./servidorTeste";
import { comPapel } from "../papel";

/** Tudo menos o Date: o servidor HTTP de teste precisa dos temporizadores de verdade. */
const NAO_TROCAR: any[] = [
    "hrtime",
    "nextTick",
    "performance",
    "queueMicrotask",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "requestIdleCallback",
    "cancelIdleCallback",
    "setImmediate",
    "clearImmediate",
    "setInterval",
    "clearInterval",
    "setTimeout",
    "clearTimeout",
];

/** Sessão 34a: data de nascimento (quem vê o quê) e aniversariantes do dia. */
describe("Nascimento e aniversariantes (HTTP)", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let outro: Usuario;

    const nova = async (nome: string, codigo: string, detalhes: object = {}, papel: "membro" | "diretor" = "membro") => {
        const pessoa = comPapel(new Usuario(nome, `${codigo}@konvex.com.br`, true, "x", ctx.senioridade, codigo, detalhes), papel);
        await ctx.factory.criarUsuarioRepository().criar(pessoa);
        return pessoa;
    };
    const lida = async (codigo: string) => (await ctx.factory.criarUsuarioRepository().buscarPorCodigo(codigo))!;
    const perfil = (corpo: object, usuario: Usuario = ctx.membro) => servidor.chamar("put", "/auth/perfil", { usuario, corpo });
    /** Nascimento que faz aniversário no dia informado (2001 não é bissexto; para 29/02 use 2000). */
    const nascidoNoDia = (dia: string) => new Date(`2001-${dia.slice(5)}T00:00:00.000Z`);

    beforeEach(async () => {
        ctx = await criarContexto();
        outro = await nova("Otto Outro", "usr-otto");
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => {
        jest.useRealTimers();
        await servidor.fechar();
    });

    describe("gravar", () => {
        it("grava o mesmo dia com AAAA-MM-DD e com o horário que a tela manda", async () => {
            const soData = await perfil({ nascimento: "2001-03-15" });
            expect(soData.status).toBe(200);
            expect(soData.corpo.nascimento).toBe("2001-03-15");
            const comHora = await perfil({ nascimento: "2001-03-15T15:00:00Z" }, outro);
            expect(comHora.corpo.nascimento).toBe("2001-03-15");
            expect((await lida(ctx.membro.codigo)).nascimento).toEqual((await lida(outro.codigo)).nascimento);
        });

        it("fora de 14 a 100 anos, no futuro ou texto solto: 400", async () => {
            const anoQueVem = `${new Date().getUTCFullYear() + 1}-01-01`;
            for (const nascimento of ["2020-01-01", "1900-01-01", anoQueVem]) {
                const r = await perfil({ nascimento });
                expect([r.status, r.corpo.codigo]).toEqual([400, "NASCIMENTO_INVALIDO"]);
            }
            expect((await perfil({ nascimento: "ontem" })).status).toBe(400);
        });

        it("quem já tem não apaga; mandar o mesmo valor não confere de novo", async () => {
            // Dado antigo fora da regra (gravado direto): segue editável enquanto o campo não muda.
            await ctx.factory
                .criarUsuarioRepository()
                .editar((await lida(ctx.membro.codigo)).copiar({ nascimento: new Date("1900-01-01T00:00:00.000Z") }));
            expect((await perfil({ nascimento: "1900-01-01", bio: "oi" })).status).toBe(200);
            const apagar = await perfil({ nascimento: null });
            expect([apagar.status, apagar.corpo.codigo]).toEqual([400, "NASCIMENTO_OBRIGATORIO"]);
            expect((await perfil({ nascimento: "" })).corpo.codigo).toBe("NASCIMENTO_OBRIGATORIO");
        });

        it("editar outro campo de quem não tem nascimento não dá 400", async () => {
            expect((await perfil({ bio: "oi" })).status).toBe(200);
            expect((await perfil({ bio: "oi de novo", nascimento: null })).status).toBe(200);
            const pelaGestao = await servidor.chamar("put", `/usuarios/${ctx.membro.codigo}`, {
                usuario: ctx.gerente,
                corpo: { nome: "Ana S.", nascimento: "" },
            });
            expect(pelaGestao.status).toBe(200);
        });

        it("a gestão também grava, e recebe a data inteira na resposta", async () => {
            const r = await servidor.chamar("put", `/usuarios/${ctx.membro.codigo}`, {
                usuario: ctx.gerente,
                corpo: { nascimento: "2002-07-09" },
            });
            expect(r.status).toBe(200);
            expect(r.corpo.nascimento).toBe("2002-07-09");
        });
    });

    describe("quem vê o quê", () => {
        beforeEach(async () => {
            await perfil({ nascimento: "2001-03-15" });
        });

        it("a própria pessoa recebe a data inteira em /auth/me e no perfil", async () => {
            const eu = await servidor.chamar("get", "/auth/me", { usuario: ctx.membro });
            expect(eu.corpo.nascimento).toBe("2001-03-15");
            const meu = await servidor.chamar("get", `/usuarios/${ctx.membro.codigo}/perfil`, { usuario: ctx.membro });
            expect(meu.corpo.usuario).toMatchObject({ nascimento: "2001-03-15", aniversario: "03-15" });
        });

        it("outro membro recebe só o aniversário (MM-DD), nunca o ano", async () => {
            const r = await servidor.chamar("get", `/usuarios/${ctx.membro.codigo}/perfil`, { usuario: outro });
            expect(r.status).toBe(200);
            expect(r.corpo.usuario.aniversario).toBe("03-15");
            expect(r.corpo.usuario).not.toHaveProperty("nascimento");
            expect(JSON.stringify(r.corpo)).not.toContain("2001-03-15");
            const pessoa = await servidor.chamar("get", `/usuarios/${ctx.membro.codigo}`, { usuario: outro });
            expect(pessoa.corpo).not.toHaveProperty("nascimento");
            expect(JSON.stringify(pessoa.corpo)).not.toContain("2001-03-15");
        });

        it("quem gere o cadastro recebe a data inteira", async () => {
            const r = await servidor.chamar("get", `/usuarios/${ctx.membro.codigo}/perfil`, { usuario: ctx.gerente });
            expect(r.corpo.usuario).toMatchObject({ nascimento: "2001-03-15", aniversario: "03-15" });
            const pessoa = await servidor.chamar("get", `/usuarios/${ctx.membro.codigo}`, { usuario: ctx.gerente });
            expect(pessoa.corpo.nascimento).toBe("2001-03-15");
        });

        it("GET /usuarios: membro não recebe nascimento de ninguém além do próprio; a gestão, de quem ela gere", async () => {
            await perfil({ nascimento: "1999-10-20" }, ctx.gerente);
            const doMembro = (await servidor.chamar("get", "/usuarios", { usuario: outro })).corpo;
            expect(doMembro.filter((p: any) => "nascimento" in p).map((p: any) => p.codigo)).toEqual([outro.codigo]);
            expect(JSON.stringify(doMembro)).not.toContain("2001-03-15");
            const daGestao = (await servidor.chamar("get", "/usuarios", { usuario: ctx.gerente })).corpo;
            const ana = daGestao.find((p: any) => p.codigo === ctx.membro.codigo);
            expect(ana.nascimento).toBe("2001-03-15");
        });

        it("o gerente não recebe o nascimento de quem está acima dele", async () => {
            const diretora = await nova("Dora Diretora", "usr-dora", { nascimento: new Date("1998-05-05T00:00:00.000Z") }, "diretor");
            const { darCargo } = await import("../papel");
            await darCargo(ctx.factory, diretora, "diretor");
            const r = await servidor.chamar("get", `/usuarios/${diretora.codigo}/perfil`, { usuario: ctx.gerente });
            expect(r.corpo.usuario.aniversario).toBe("05-05");
            expect(JSON.stringify(r.corpo)).not.toContain("1998-05-05");
            const lista = (await servidor.chamar("get", "/usuarios", { usuario: ctx.gerente })).corpo;
            expect(JSON.stringify(lista)).not.toContain("1998-05-05");
        });

        it("a pessoa embutida em outras respostas (equipe do projeto) não leva o nascimento", async () => {
            const { criarProjeto } = await import("../fixtures");
            await criarProjeto(ctx.factory, await lida(ctx.membro.codigo));
            const projetos = await servidor.chamar("get", "/projetos", { usuario: ctx.gerente });
            expect(projetos.status).toBe(200);
            expect(JSON.stringify(projetos.corpo)).not.toContain("2001-03-15");
            expect(JSON.stringify(projetos.corpo)).not.toContain("parabensVistoEm");
        });
    });

    describe("perfil obrigatório", () => {
        it("sem nascimento, a pendência aparece; depois de preencher, some", async () => {
            const antes = await servidor.chamar("get", "/auth/me", { usuario: ctx.membro });
            expect(antes.corpo.pendenciasPerfil).toContain("nascimento");
            const depois = await perfil({ nascimento: "2001-03-15" });
            expect(depois.corpo.pendenciasPerfil).not.toContain("nascimento");
        });
    });

    describe("aniversariantes do dia", () => {
        const hoje = () => servidor.chamar("get", "/aniversariantes/hoje", { usuario: ctx.membro });

        it("sem login: 401", async () => {
            expect((await servidor.chamar("get", "/aniversariantes/hoje")).status).toBe(401);
            expect((await servidor.chamar("post", "/aniversariantes/visto", { corpo: {} })).status).toBe(401);
        });

        it("lista só quem está na EJ e faz aniversário hoje, sem o ano", async () => {
            const dia = diaDeSaoPaulo();
            const nascimento = nascidoNoDia(dia);
            await nova("Bia Barros", "usr-bia", { nascimento, foto: "11111111-1111-4111-8111-111111111111.webp" });
            await nova("Tito Trainee", "usr-tito", { nascimento, status: StatusPessoa.TRAINEE });
            await nova("Ivo Inativo", "usr-ivo", { nascimento, status: StatusPessoa.INATIVO });
            await nova("Nei Normal", "usr-nei", { nascimento: new Date(nascimento.getTime() + 3 * 86_400_000) });
            const r = await hoje();
            expect(r.status).toBe(200);
            expect(r.corpo.dia).toBe(dia);
            expect(r.corpo.visto).toBe(false);
            expect(r.corpo.pessoas.map((p: any) => p.nome)).toEqual(["Bia Barros", "Tito Trainee"]);
            expect(r.corpo.pessoas[0]).toEqual({
                codigo: "usr-bia",
                nome: "Bia Barros",
                nomeExibicao: null,
                foto: "11111111-1111-4111-8111-111111111111.webp",
                cargo: null,
                area: null,
            });
            expect(JSON.stringify(r.corpo)).not.toContain("2001");
        });

        it("traz o cargo e a área que o topo mostra", async () => {
            const { darCargo } = await import("../papel");
            const bia = await nova("Bia Barros", "usr-bia", { nascimento: nascidoNoDia(diaDeSaoPaulo()) });
            await darCargo(ctx.factory, bia, "gerente");
            expect((await hoje()).corpo.pessoas[0]).toMatchObject({ cargo: "Gerente", area: "Área de teste" });
        });

        it("visto vale só para quem marcou e só naquele dia", async () => {
            await nova("Bia Barros", "usr-bia", { nascimento: nascidoNoDia(diaDeSaoPaulo()) });
            const marcar = await servidor.chamar("post", "/aniversariantes/visto", { usuario: ctx.membro, corpo: {} });
            expect(marcar.status).toBe(204);
            expect((await hoje()).corpo.visto).toBe(true);
            expect((await servidor.chamar("get", "/aniversariantes/hoje", { usuario: outro })).corpo.visto).toBe(false);

            // Relógio no dia seguinte (só o Date é trocado; os temporizadores do servidor seguem reais).
            const amanha = new Date(Date.now() + 86_400_000);
            jest.useFakeTimers({ now: amanha, doNotFake: NAO_TROCAR });
            const r = await hoje();
            expect(r.corpo.dia).toBe(diaDeSaoPaulo(amanha));
            expect(r.corpo.visto).toBe(false);
        });

        it("fechar a tela depois da meia-noite grava o dia mostrado, não o do clique", async () => {
            const ontem = diaDeSaoPaulo();
            const amanha = new Date(Date.now() + 86_400_000);
            await nova("Bia Barros", "usr-bia", { nascimento: nascidoNoDia(diaDeSaoPaulo(amanha)) });
            jest.useFakeTimers({ now: amanha, doNotFake: NAO_TROCAR });
            // A tela mostrava o dia anterior: os parabéns de hoje ainda aparecem.
            await servidor.chamar("post", "/aniversariantes/visto", { usuario: ctx.membro, corpo: { dia: ontem } });
            expect((await hoje()).corpo.visto).toBe(false);
            // Dia estranho (futuro, antigo, lixo) conta como hoje.
            await servidor.chamar("post", "/aniversariantes/visto", { usuario: ctx.membro, corpo: { dia: "2020-01-01" } });
            expect((await hoje()).corpo.visto).toBe(true);
        });

        it("editar o perfil depois de ver os parabéns não desfaz o visto", async () => {
            await servidor.chamar("post", "/aniversariantes/visto", { usuario: ctx.membro, corpo: {} });
            await perfil({ bio: "mudei" });
            expect((await hoje()).corpo.visto).toBe(true);
        });

        it("servidor em UTC às 22h de São Paulo: o dia é o de São Paulo", async () => {
            // 02/12 22h30 em São Paulo = 03/12 01h30 UTC.
            jest.useFakeTimers({ now: new Date("2026-12-03T01:30:00Z"), doNotFake: NAO_TROCAR });
            await nova("Bia Barros", "usr-bia", { nascimento: new Date("2001-12-02T00:00:00.000Z") });
            await nova("Caio Costa", "usr-caio", { nascimento: new Date("2001-12-03T00:00:00.000Z") });
            const r = await hoje();
            expect(r.corpo.dia).toBe("2026-12-02");
            expect(r.corpo.pessoas.map((p: any) => p.nome)).toEqual(["Bia Barros"]);
        });

        it("nascido em 29/02 aparece em 28/02 de ano comum e não em 28/02 de ano bissexto", async () => {
            await nova("Bia Bissexta", "usr-bia", { nascimento: new Date("2000-02-29T00:00:00.000Z") });
            jest.useFakeTimers({ now: new Date("2027-02-28T15:00:00Z"), doNotFake: NAO_TROCAR });
            expect((await hoje()).corpo.pessoas.map((p: any) => p.nome)).toEqual(["Bia Bissexta"]);
            jest.setSystemTime(new Date("2028-02-28T15:00:00Z"));
            expect((await hoje()).corpo.pessoas).toEqual([]);
            jest.setSystemTime(new Date("2028-02-29T15:00:00Z"));
            expect((await hoje()).corpo.pessoas.map((p: any) => p.nome)).toEqual(["Bia Bissexta"]);
        });
    });
});
