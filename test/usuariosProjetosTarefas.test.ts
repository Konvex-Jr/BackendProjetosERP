import { obrigatoriosDoProjeto, PODE_TUDO } from "./fixtures";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import Usuario from "../source/domain/entity/Usuario";
import SenioridadeUsuario from "../source/domain/entity/SenioridadeUsuario";
import StatusTarefa from "../source/domain/enum/StatusTarefa";
import PrioridadeTarefa from "../source/domain/enum/PrioridadeTarefa";
import CriarProjeto from "../source/useCases/projetos/CriarProjeto";
import ListarProjetos from "../source/useCases/projetos/ListarProjetos";
import EditarProjeto from "../source/useCases/projetos/EditarProjeto";
import AlternarStatusProjeto from "../source/useCases/projetos/AlternarStatusProjeto";
import ExcluirProjeto from "../source/useCases/projetos/ExcluirProjeto";
import CriarTarefa from "../source/useCases/tarefas/CriarTarefa";
import ListarTarefas from "../source/useCases/tarefas/ListarTarefas";
import EditarTarefa from "../source/useCases/tarefas/EditarTarefa";
import AlterarStatusTarefa from "../source/useCases/tarefas/AlterarStatusTarefa";
import ExcluirTarefa from "../source/useCases/tarefas/ExcluirTarefa";
import ListarUsuarios from "../source/useCases/pessoas/ListarUsuarios";
import EditarUsuario from "../source/useCases/pessoas/EditarUsuario";
import InativarUsuario from "../source/useCases/pessoas/InativarUsuario";
import { comPapel } from "./papel";

describe("Casos de uso de usuários, projetos e tarefas", () => {
    let factory: MemoryRepositoryFactory;
    let membro: Usuario;
    const inicio = new Date("2026-10-12T00:00:00.000Z");
    const fim = new Date("2026-10-30T00:00:00.000Z");
    beforeEach(async () => {
        factory = new MemoryRepositoryFactory();
        const senioridade = new SenioridadeUsuario("pleno", "Pleno", 75);
        membro = comPapel(new Usuario("Ana", "ana@konvex.com.br", true, "hash", senioridade, "usr-ana"), "membro");
        await factory.criarUsuarioRepository().criar(membro);
    });

    test("lista usuários", async () => {
        expect(await new ListarUsuarios(factory).execute()).toHaveLength(1);
    });

    test("edita usuário e normaliza o e-mail", async () => {
        const atualizado = await new EditarUsuario(factory).execute({
            codigo: membro.codigo,
            nome: " Ana Silva ",
            email: " ANA@KONVEX.COM.BR ",
            senioridade: membro.senioridade,
        });
        expect(atualizado.nome).toBe("Ana Silva");
        expect(atualizado.email).toBe("ana@konvex.com.br");
    });

    test("inativa usuário", async () => {
        await new InativarUsuario(factory).execute(membro.codigo, "Formou-se");
        expect((await factory.criarUsuarioRepository().buscarPorCodigo(membro.codigo))?.ativo).toBe(false);
    });

    test("cria, lista, edita, conclui e reabre projeto", async () => {
        const criar = new CriarProjeto(factory);
        const projeto = await criar.execute({
            ...(await obrigatoriosDoProjeto(factory)),
            nome: " Projeto A ",
            descricao: " Descrição ",
            dataInicio: inicio,
            dataFim: fim,
            codigosMembros: [membro.codigo],
        });
        expect(projeto.nome).toBe("Projeto A");
        expect(await new ListarProjetos(factory).execute(membro.codigo)).toHaveLength(1);
        const editado = await new EditarProjeto(factory).execute({
            codigo: projeto.codigo,
            nome: "Projeto B",
            descricao: "Nova descrição",
            dataInicio: inicio,
            dataFim: fim,
            codigosMembros: [membro.codigo],
        });
        expect(editado.nome).toBe("Projeto B");
        const alternar = new AlternarStatusProjeto(factory);
        expect((await alternar.execute(projeto.codigo)).status).toBe("concluido");
        expect((await alternar.execute(projeto.codigo)).status).toBe("em_execucao");
    });

    test("cria, filtra, edita, conclui e exclui tarefa", async () => {
        const projeto = await new CriarProjeto(factory).execute({
            ...(await obrigatoriosDoProjeto(factory)),
            nome: "Projeto",
            descricao: "Descrição",
            dataInicio: inicio,
            dataFim: fim,
            codigosMembros: [membro.codigo],
        });
        const tarefa = await new CriarTarefa(factory).execute({
            codigoProjeto: projeto.codigo,
            titulo: " Tarefa A ",
            dataInicio: inicio,
            dataFim: fim,
            prioridade: PrioridadeTarefa.P2,
            codigosResponsaveis: [membro.codigo],
        });
        expect(tarefa.titulo).toBe("Tarefa A");
        expect(await new ListarTarefas(factory).execute({ codigoProjeto: projeto.codigo })).toHaveLength(1);
        expect(await new ListarTarefas(factory).execute({ codigoResponsavel: membro.codigo })).toHaveLength(1);
        const editada = await new EditarTarefa(factory).execute({
            codigo: tarefa.codigo,
            titulo: "Tarefa B",
            dataInicio: inicio,
            dataFim: fim,
            status: StatusTarefa.PENDENTE,
            prioridade: PrioridadeTarefa.P1,
            codigosResponsaveis: [membro.codigo],
        });
        expect(editada.titulo).toBe("Tarefa B");
        const concluida = await new AlterarStatusTarefa(factory).execute(
            tarefa.codigo,
            StatusTarefa.CONCLUIDA,
            PODE_TUDO,
            new Date("2026-10-20T00:00:00.000Z"),
        );
        expect(concluida.status).toBe(StatusTarefa.CONCLUIDA);
        expect(concluida.dataConclusao).toBeInstanceOf(Date);
        await new ExcluirTarefa(factory).execute(tarefa.codigo);
        expect(await new ListarTarefas(factory).execute()).toHaveLength(0);
    });

    test("exclui projeto e suas tarefas", async () => {
        const projeto = await new CriarProjeto(factory).execute({
            ...(await obrigatoriosDoProjeto(factory)),
            nome: "Projeto",
            descricao: "Descrição",
            dataInicio: inicio,
            dataFim: fim,
            codigosMembros: [membro.codigo],
        });
        await new CriarTarefa(factory).execute({
            codigoProjeto: projeto.codigo,
            titulo: "Tarefa",
            dataInicio: inicio,
            dataFim: fim,
            codigosResponsaveis: [membro.codigo],
        });
        await new ExcluirProjeto(factory).execute(projeto.codigo);
        expect(await new ListarProjetos(factory).execute()).toHaveLength(0);
        expect(await new ListarTarefas(factory).execute()).toHaveLength(0);
    });
});
