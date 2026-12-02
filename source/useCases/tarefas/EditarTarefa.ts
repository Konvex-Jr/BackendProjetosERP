import { registrarMudanca } from "./HistoricoTarefa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Tarefa from "../../domain/entity/Tarefa";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import EditarTarefaInput from "./EditarTarefaInput";
import { PapelColuna } from "../../domain/enum/ColunaProjeto";
import { hoje } from "../../shared/datas";
import { colunaDoProjeto } from "./colunaDoProjeto";
import { limparResponsaveisQueSairam, montarChecklist } from "./montarChecklist";
import { destinoNoQuadro, EfeitoNoQuadro } from "./destinoNoQuadro";
import { avisarAprovacao } from "../avisos/registrarAvisos";
import { conferirDependencias, conferirFase, conferirRequisitos, mudouCronograma } from "./conferirCronograma";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

export default class EditarTarefa {
    private readonly tarefas;
    private readonly usuarios;
    private readonly projetos;
    constructor(private readonly factory: RepositoryFactoryInterface) {
        this.tarefas = factory.criarTarefaRepository();
        this.usuarios = factory.criarUsuarioRepository();
        this.projetos = factory.criarProjetoRepository();
    }
    async execute(input: EditarTarefaInput): Promise<Tarefa> {
        const atual = await this.tarefas.buscarPorCodigo(input.codigo);
        if (!atual) throw new ErroNaoEncontrado("Tarefa não encontrada.");
        const todas = await this.usuarios.listar();
        const projeto = await this.projetos.buscarPorCodigo(atual.projeto.codigo);
        if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
        const jaEram = new Set(atual.responsaveis.map((r) => r.codigo));
        const responsaveis = input.manterResponsaveis
            ? atual.responsaveis
            : [...new Set(input.codigosResponsaveis)].map((c) => {
                  const u = todas.find((x) => x.codigo === c && x.ativo);
                  if (!u) throw new ErroNaoEncontrado(`Responsável ativo não encontrado: ${c}`);
                  // Quem já era responsável continua, mesmo que tenha saído da equipe; quem entra precisa estar nela.
                  if (!jaEram.has(c) && !projeto.membros.some((m) => m.codigo === c))
                      throw new ErroValidacao(`${u.nome} não está na equipe do projeto.`, "RESPONSAVEL_FORA_DO_PROJETO");
                  return u;
              });
        // Sessão 33a: ausente mantém; conferido só o que muda (dado antigo não trava a edição do resto).
        const dependencias = input.codigosDependencias === undefined ? atual.dependeDe : [...new Set(input.codigosDependencias)];
        const codigoFase = input.codigoFase === undefined ? atual.codigoFase : input.codigoFase;
        const requisitos = input.requisitos === undefined ? atual.requisitos : [...new Set(input.requisitos)];
        const pronto = input.prontoQuando === undefined ? atual.prontoQuando : input.prontoQuando;
        const cronograma = {
            codigoFase,
            requisitos,
            prontoQuando: pronto == null ? null : String(pronto).trim() || null,
            horasEstimadas: input.horasEstimadas === undefined ? atual.horasEstimadas : input.horasEstimadas,
        };
        // Sessão 33b: só o líder e a gestão mudam o cronograma (o geral fica de fora, ver regrasTarefa). Antes das
        // conferências, para quem não pode receber 403 e não um erro sobre o valor que nem poderia mudar.
        if (input.regras && !input.regras.cronograma && mudouCronograma(atual, { ...cronograma, dependeDe: dependencias })) {
            throw new ErroProibido(MENSAGENS_DE_ERRO.TAREFA.CRONOGRAMA_SO_LIDER, "CRONOGRAMA_SO_LIDER");
        }
        await conferirDependencias(
            this.factory,
            projeto,
            atual.codigo,
            dependencias.filter((c) => !atual.dependeDe.includes(c)),
        );
        if (codigoFase !== atual.codigoFase) await conferirFase(this.factory, projeto, codigoFase);
        await conferirRequisitos(
            this.factory,
            projeto,
            requisitos.filter((c) => !atual.requisitos.includes(c)),
        );
        // Com coluna, ela vale; sem, o status escolhe a coluna.
        let coluna = null;
        const status = input.manterSituacao ? atual.status : input.status;
        const codigoColuna = input.manterSituacao ? (atual.coluna?.codigo ?? null) : input.codigoColuna;
        if (codigoColuna) coluna = colunaDoProjeto(projeto, codigoColuna);
        else if (Object.values(StatusTarefa).includes(status)) coluna = projeto.colunaParaStatus(status, atual.coluna);
        // Sessão 32a: só quando a coluna muda (dado antigo não trava a edição do resto).
        let efeito: EfeitoNoQuadro = null;
        if (input.regras && coluna && coluna.codigo !== atual.coluna.codigo) {
            ({ destino: coluna, efeito } = destinoNoQuadro(projeto, atual.coluna, coluna, input.regras));
        }
        const concluida = coluna ? coluna.papel === PapelColuna.CONCLUIDA : status === "concluida";
        const sairam = new Set([...jaEram].filter((c) => !responsaveis.some((r) => r.codigo === c)));
        const checklist =
            input.checklist === undefined
                ? limparResponsaveisQueSairam(atual.checklist, responsaveis)
                : montarChecklist(input.checklist, { responsaveis, sairam, atuais: atual.checklist });

        const editada = new Tarefa(
            atual.projeto,
            input.titulo,
            input.dataInicio,
            input.dataFim,
            status,
            input.descricao ?? null,
            concluida ? (atual.dataConclusao ?? hoje()) : null,
            dependencias,
            responsaveis,
            checklist,
            atual.codigo,
            concluida ? (atual.dataConclusao ? atual.concluidaPor : (input.quem ?? null)) : null,
            atual.criadaPor,
            coluna,
            cronograma,
        );
        editada.exigirConclusaoCoerente();
        // Corrigir a data só vale para quem pode mudar a situação, se a tarefa já era concluída, segue concluída
        // (reabrir zera a data) e a data mudou de fato; reenviar a mesma data não a revalida (a tarefa pode ter
        // sido concluída antes do início).
        const corrigir =
            !input.manterSituacao &&
            concluida &&
            atual.status === StatusTarefa.CONCLUIDA &&
            input.dataConclusao &&
            input.dataConclusao.getTime() !== atual.dataConclusao?.getTime();
        const gravada = await this.tarefas.editar(corrigir ? editada.comDataConclusao(input.dataConclusao as Date, hoje()) : editada);
        if (efeito) await avisarAprovacao(this.factory, efeito, gravada, projeto, input.quem?.codigo ?? null);
        await registrarMudanca(this.factory, atual, gravada, input.quem?.codigo ?? null, efeito);
        return gravada;
    }
}
