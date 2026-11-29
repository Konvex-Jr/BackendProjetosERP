import { criarContexto, criarProjeto, criarTarefa } from "./fixtures";

/** Sessão 32b (revisão final): a predecessora na lixeira é ignorada só enquanto estiver lá. */
test("gravar a tarefa com a predecessora na lixeira não apaga o vínculo", async () => {
    const { factory, membro } = await criarContexto();
    const projeto = await criarProjeto(factory, membro);
    const a = await criarTarefa(factory, membro, projeto, "t-a");
    const b = await criarTarefa(factory, membro, projeto, "t-b");
    const repo = factory.criarTarefaRepository();
    await repo.editar(b.comDependencia(a));
    await repo.moverParaLixeira(a.codigo, membro.codigo, new Date());
    const lida = (await repo.buscarPorCodigo(b.codigo))!;
    expect(lida.dependeDe).toBeNull();
    await repo.editar(lida);
    await repo.restaurar(a.codigo);
    expect((await repo.buscarPorCodigo(b.codigo))!.dependeDe?.codigo).toBe(a.codigo);
});
