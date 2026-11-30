import GerirFasesProjeto from "../source/useCases/projetos/GerirFasesProjeto";
import { ErroNaoEncontrado } from "../source/shared/erros/ErroNaoEncontrado";
import { criarContexto, criarProjeto } from "./fixtures";

/** Sessão 33a: regras da lista de fases (a rota e as permissões estão em http/fases.test.ts). */
describe("GerirFasesProjeto", () => {
    it("grava na ordem, recusa nomes repetidos sem olhar maiúsculas e barra projeto que não existe", async () => {
        const { factory, membro } = await criarContexto();
        const projeto = await criarProjeto(factory, membro);
        const uc = new GerirFasesProjeto(factory);
        const gravadas = await uc.execute({
            codigoProjeto: projeto.codigo,
            fases: [
                { nome: "B", cor: "azul" },
                { nome: "A", cor: "verde" },
            ],
        });
        expect(gravadas.map((f) => [f.nome, f.ordem])).toEqual([
            ["B", 0],
            ["A", 1],
        ]);
        await expect(
            uc.execute({
                codigoProjeto: projeto.codigo,
                fases: [
                    { nome: "Fase", cor: "azul" },
                    { nome: "FASE ", cor: "azul" },
                ],
            }),
        ).rejects.toMatchObject({ codigo: "FASE_NOME_REPETIDO" });
        await expect(uc.execute({ codigoProjeto: "nao-existe", fases: [] })).rejects.toBeInstanceOf(ErroNaoEncontrado);
        // O repositório em memória também responde 404 (como o banco) para projeto que não existe.
        await expect(factory.criarFaseProjetoRepository().substituir("nao-existe", [])).rejects.toBeInstanceOf(ErroNaoEncontrado);
    });
});
