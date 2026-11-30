import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";

/** Sessão 32b (revisão final) e 33a (várias predecessoras): a da lixeira é ignorada só enquanto estiver lá. */
test("gravar a tarefa com uma predecessora na lixeira não apaga o vínculo", async () => {
    const { factory, membro } = await criarContexto();
    const projeto = await criarProjeto(factory, membro);
    const a = await criarTarefa(factory, membro, projeto, "t-a");
    const b = await criarTarefa(factory, membro, projeto, "t-b");
    const c = await criarTarefa(factory, membro, projeto, "t-c");
    const repo = factory.criarTarefaRepository();
    await repo.editar(b.comDependencias([a.codigo, c.codigo]));
    await repo.moverParaLixeira(a.codigo, membro.codigo, new Date());
    const lida = (await repo.buscarPorCodigo(b.codigo))!;
    expect(lida.dependeDe).toEqual([c.codigo]);
    await repo.editar(lida);
    await repo.restaurar(a.codigo);
    expect((await repo.buscarPorCodigo(b.codigo))!.dependeDe).toEqual([a.codigo, c.codigo]);
});

test("excluir de vez a predecessora tira o vínculo", async () => {
    const { factory, membro } = await criarContexto();
    const projeto = await criarProjeto(factory, membro);
    const a = await criarTarefa(factory, membro, projeto, "t-a");
    const b = await criarTarefa(factory, membro, projeto, "t-b");
    const repo = factory.criarTarefaRepository();
    await repo.editar(b.comDependencias([a.codigo]));
    await repo.excluir(a.codigo);
    expect((await repo.buscarPorCodigo(b.codigo))!.dependeDe).toEqual([]);
});
