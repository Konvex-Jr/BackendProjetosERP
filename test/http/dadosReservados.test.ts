import Usuario from "../../source/domain/entity/Usuario";
import StatusPessoa from "../../source/domain/enum/StatusPessoa";
import { criarContexto } from "../fixtures";
import { comPapel } from "../papel";
import { subirServidor } from "./servidorTeste";

/**
 * Teste de invasão de 18/12/2026: qualquer pessoa logada, inclusive trainee, recebia o motivo da saída de quem
 * saiu, o valor por hora de cada senioridade e as permissões de cada cargo.
 */
describe("Dados reservados à gestão", () => {
    let ctx: Awaited<ReturnType<typeof criarContexto>>;
    let servidor: Awaited<ReturnType<typeof subirServidor>>;
    let presidente: Usuario;
    let saiu: Usuario;

    beforeEach(async () => {
        ctx = await criarContexto();
        const usuarios = ctx.factory.criarUsuarioRepository();
        presidente = comPapel(new Usuario("Pri", "pri@konvex.com.br", true, "x", ctx.senioridade, "usr-pri"), "presidente");
        await usuarios.criar(presidente);
        saiu = new Usuario("Oto", "oto@konvex.com.br", false, "x", ctx.senioridade, "usr-oto", {
            status: StatusPessoa.INATIVO,
            motivoSaida: "Formatura",
            dataSaida: new Date("2026-06-30T00:00:00.000Z"),
        });
        await usuarios.criar(saiu);
        servidor = await subirServidor(ctx.factory);
    });

    afterEach(async () => servidor.fechar());

    const ler = async (caminho: string, usuario: Usuario) => {
        const r = await servidor.chamar("get", caminho, { usuario });
        expect([caminho, r.status]).toEqual([caminho, 200]);
        return r.corpo;
    };

    it("motivo da saída: só quem cuida do cadastro de pessoas recebe", async () => {
        const daLista = (lista: any[]) => lista.find((p) => p.codigo === saiu.codigo);

        const paraMembro = daLista(await ler("/usuarios?status=inativo", ctx.membro));
        expect(paraMembro.nome).toBe("Oto");
        expect(paraMembro).not.toHaveProperty("motivoSaida");
        expect(await ler(`/usuarios/${saiu.codigo}`, ctx.membro)).not.toHaveProperty("motivoSaida");
        expect((await ler(`/usuarios/${saiu.codigo}/perfil`, ctx.membro)).usuario).not.toHaveProperty("motivoSaida");

        for (const gestor of [ctx.gerente, presidente]) {
            expect(daLista(await ler("/usuarios?status=inativo", gestor)).motivoSaida).toBe("Formatura");
            expect((await ler(`/usuarios/${saiu.codigo}`, gestor)).motivoSaida).toBe("Formatura");
            expect((await ler(`/usuarios/${saiu.codigo}/perfil`, gestor)).usuario.motivoSaida).toBe("Formatura");
        }
    });

    it("valor por hora: fora da lista de pessoas; nas senioridades, só para quem simula preços ou configura", async () => {
        const pessoas = await ler("/usuarios", presidente);
        expect(pessoas.length).toBeGreaterThan(0);
        for (const p of pessoas) if (p.senioridade) expect(p.senioridade).not.toHaveProperty("valorHora");

        const paraMembro = await ler("/senioridades", ctx.membro);
        expect(paraMembro.length).toBeGreaterThan(0);
        for (const s of paraMembro) expect(Object.keys(s).sort()).toEqual(["codigo", "nome", "ordem"]);
        const paraGestor = await ler("/senioridades", ctx.gerente);
        expect(paraGestor.map((s: any) => s.codigo)).toEqual(paraMembro.map((s: any) => s.codigo));
        for (const s of paraGestor) expect(typeof s.valorHora).toBe("number");
    });

    it("permissões de cada cargo: só para quem gere a grade ou a estrutura", async () => {
        const { default: Cargo } = await import("../../source/domain/entity/Cargo");
        const cargos = ctx.factory.criarCargoRepository();
        const antes = await cargos.listar();
        if (antes.length === 0) await cargos.criar(new Cargo("Assessor", true, "cargo-assessor", false, 5));

        const paraMembro = await ler("/cargos", ctx.membro);
        expect(paraMembro.length).toBeGreaterThan(0);
        for (const c of paraMembro) {
            expect(c).not.toHaveProperty("permissoes");
            expect(c).toHaveProperty("nome");
            expect(c).toHaveProperty("posicao");
        }
        for (const c of await ler("/cargos", presidente)) expect(Array.isArray(c.permissoes)).toBe(true);
    });
});
