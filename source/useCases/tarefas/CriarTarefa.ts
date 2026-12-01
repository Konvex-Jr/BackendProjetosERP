import { registrarMudanca } from "./HistoricoTarefa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import Projeto from "../../domain/entity/Projeto";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { PapelColuna } from "../../domain/enum/ColunaProjeto";
import { hoje } from "../../shared/datas";
import CriarTarefaInput from "./CriarTarefaInput";
import { colunaDoProjeto } from "./colunaDoProjeto";
import { montarChecklist } from "./montarChecklist";
import { conferirDependencias, conferirFase, conferirRequisitos } from "./conferirCronograma";

export default class CriarTarefa {
    private readonly tarefas;
    private readonly projetos;
    private readonly usuarios;
    constructor(private readonly factory: RepositoryFactoryInterface) {
        this.tarefas = factory.criarTarefaRepository();
        this.projetos = factory.criarProjetoRepository();
        this.usuarios = factory.criarUsuarioRepository();
    }
    async execute(input: CriarTarefaInput): Promise<Tarefa> {
        let projeto: Projeto | null = null;
        if (input.codigoProjeto) {
            projeto = await this.projetos.buscarPorCodigo(input.codigoProjeto);
            if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        }
        const dependencias = [...new Set(input.codigosDependencias ?? [])];
        const codigoFase = input.codigoFase ?? null;
        const requisitos = [...new Set(input.requisitos ?? [])];
        if (projeto) {
            await conferirFase(this.factory, projeto, codigoFase);
            await conferirDependencias(this.factory, projeto, null, dependencias);
            await conferirRequisitos(this.factory, projeto, requisitos);
        }
        const coluna = projeto ? (input.codigoColuna ? colunaDoProjeto(projeto, input.codigoColuna) : projeto.colunaDeEntrada) : null;
        const nasceConcluida = coluna?.papel === PapelColuna.CONCLUIDA;
        const todos = await this.usuarios.listar();
        const responsaveis = [...new Set(input.codigosResponsaveis ?? [])].map((c) => {
            const u = todos.find((x) => x.codigo === c && x.ativo);
            if (!u) throw new ErroNaoEncontrado(`Responsável ativo não encontrado: ${c}`);
            if (projeto && !projeto.membros.some((m) => m.codigo === c))
                throw new ErroValidacao(`${u.nome} não está na equipe do projeto.`, "RESPONSAVEL_FORA_DO_PROJETO");
            return u;
        });
        const tarefa = new Tarefa(
            // Sem projeto, o construtor recusa com PROJETO_OBRIGATORIO.
            projeto as Projeto,
            (input.titulo ?? "").trim(),
            input.dataInicio,
            input.dataFim,
            undefined,
            input.descricao ?? null,
            nasceConcluida ? hoje() : null,
            dependencias,
            responsaveis,
            montarChecklist(input.checklist ?? [], { responsaveis }),
            undefined,
            nasceConcluida ? (input.criadaPor ?? null) : null,
            input.criadaPor ?? null,
            coluna,
            { codigoFase, prontoQuando: input.prontoQuando ?? null, horasEstimadas: input.horasEstimadas ?? null, requisitos },
        );
        tarefa.exigirConclusaoCoerente();
        const criada = await this.tarefas.criar(tarefa);
        await registrarMudanca(this.factory, null, criada, input.criadaPor?.codigo ?? null);
        return criada;
    }
}
