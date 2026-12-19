import Area from "../source/domain/entity/Area";
import Cargo from "../source/domain/entity/Cargo";
import PeriodoArea from "../source/domain/entity/PeriodoArea";
import Usuario from "../source/domain/entity/Usuario";
import StatusPessoa from "../source/domain/enum/StatusPessoa";
import { preencherAreasAtuais } from "../source/useCases/pessoas/areasAtuais";
import { criarContexto } from "./fixtures";
import { comPapel } from "./papel";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("preencherAreasAtuais", () => {
    test("preenche duas pessoas com uma consulta só, apenas com os períodos abertos", async () => {
        const { factory, membro, gerente } = await criarContexto();
        const projetos = new Area("Projetos");
        const marketing = new Area("Marketing");
        const gerenteCargo = new Cargo("Gerente", true, undefined, true);
        const periodos = factory.criarPeriodoAreaRepository();
        await periodos.criar(new PeriodoArea(membro.codigo, projetos, gerenteCargo, dia("2026-02-01"), null, null));
        await periodos.criar(new PeriodoArea(membro.codigo, marketing, null, dia("2025-02-01"), dia("2026-01-01"), null));
        await periodos.criar(new PeriodoArea(gerente.codigo, marketing, new Cargo("Assessor"), dia("2026-03-01"), null, null));

        const espiao = jest.spyOn(periodos, "listarAbertosDe");
        const [m, g] = await preencherAreasAtuais(factory, [membro, gerente]);

        expect(espiao).toHaveBeenCalledTimes(1);
        expect(m.areaAtual).toEqual({ codigo: projetos.codigo, nome: "Projetos" });
        expect(m.cargoAtual).toEqual({ codigo: gerenteCargo.codigo, nome: "Gerente", posicao: gerenteCargo.posicao });
        expect(g.areaAtual?.nome).toBe("Marketing");
        expect(m.toJSON()).toMatchObject({ areaAtual: { nome: "Projetos" }, cargoAtual: { nome: "Gerente" } });
        expect(m.toJSON()).not.toHaveProperty("areas");
    });

    test("pessoa fora da EJ com período aberto (dado incoerente) fica sem áreas atuais", async () => {
        const { factory, senioridade } = await criarContexto();
        const alumni = comPapel(
            new Usuario("Beto", "beto@konvex.com.br", false, "hash", senioridade, "usr-beto", {
                status: StatusPessoa.INATIVO,
            }),
            "membro",
        );
        await factory.criarUsuarioRepository().criar(alumni);
        await factory
            .criarPeriodoAreaRepository()
            .criar(new PeriodoArea(alumni.codigo, new Area("Projetos"), new Cargo("Assessor"), dia("2026-01-01"), null, null));

        const [preenchido] = await preencherAreasAtuais(factory, [alumni]);
        expect(preenchido.areaAtual).toBeNull();
        expect(preenchido.cargoAtual).toBeNull();
    });

    test("pessoa nova nasce sem área nem cargo", async () => {
        const { membro } = await criarContexto();
        expect(membro.areaAtual).toBeNull();
        expect(membro.cargoAtual).toBeNull();
        expect(membro.toJSON()).not.toHaveProperty("area");
        expect(membro.toJSON()).not.toHaveProperty("cargo");
    });
});
