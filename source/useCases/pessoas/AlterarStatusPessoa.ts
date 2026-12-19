import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Usuario from "../../domain/entity/Usuario";
import { hoje } from "../../domain/entity/Participacao";
import StatusPessoa, { STATUS_DE_SAIDA, STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { removerContaGoogle } from "../google/acessoGoogle";
import GerirPeriodosArea from "./GerirPeriodosArea";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { encerrarTodasAsSessoes } from "../auth/emitirSessao";

export interface AlterarStatusPessoaInput {
    codigo: string;
    status: StatusPessoa;
    /** Data de saída para Inativo (padrão: hoje). */
    dataSaida?: Date | null;
    /** Obrigatório ao mudar para Inativo; em Inativo → Inativo só troca se vier preenchido. */
    motivoSaida?: string | null;
    /**
     * Se verdadeiro (padrão), encerra as participações em aberto com a mesma data de saída.
     * A decisão final está em aberto (QA-31); por isso a pessoa que faz a mudança escolhe.
     */
    encerrarParticipacoes?: boolean;
    /** Sessão 37: na volta à EJ (fora → Ativo); sem eles, Assessor na área obrigatória. */
    codigoArea?: string | null;
    codigoCargo?: string | null;
}

export interface AlterarStatusPessoaOutput {
    usuario: Usuario;
    participacoesEncerradas: number;
    /** Períodos em aberto nas áreas que a saída encerrou (sempre, com a data de saída). */
    periodosEncerrados: number;
}

/**
 * PR-01 e RN-01: a saída muda o status para Inativo e registra a data.
 * Nada é apagado: projetos, tarefas, documentos e capacitações continuam ligados à pessoa.
 * Só a conta Google conectada sai (sessão 34b), e a chave é revogada no Google depois do COMMIT.
 */
export default class AlterarStatusPessoa {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(input: AlterarStatusPessoaInput, quem: UsuarioAutenticado | null = null): Promise<AlterarStatusPessoaOutput> {
        let revogarGoogle = async () => {};
        const saida = await this.factory.emTransacao(async (tx) => {
            const r = await this.alterar(tx, input, quem);
            revogarGoogle = r.revogarGoogle;
            return r.saida;
        });
        await revogarGoogle();
        return saida;
    }

    private async alterar(
        factory: RepositoryFactoryInterface,
        input: AlterarStatusPessoaInput,
        quem: UsuarioAutenticado | null,
    ): Promise<{ saida: AlterarStatusPessoaOutput; revogarGoogle: () => Promise<void> }> {
        if (!Object.values(StatusPessoa).includes(input.status)) {
            throw new ErroValidacao("Status de pessoa inválido.", "STATUS_PESSOA_INVALIDO");
        }
        const usuarios = factory.criarUsuarioRepository();
        const atual = await usuarios.buscarPorCodigo(input.codigo);
        if (!atual) throw new ErroNaoEncontrado("Usuário não encontrado.");

        // Trainee é só a etapa de entrada (sessão 20): quem já saiu dela não volta.
        if (input.status === StatusPessoa.TRAINEE && atual.status !== StatusPessoa.TRAINEE) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.STATUS_TRAINEE_SO_NA_ENTRADA, "STATUS_TRAINEE_SO_NA_ENTRADA");
        }

        const saindo = STATUS_DE_SAIDA.includes(input.status);
        // Saída no futuro deixaria os períodos nas áreas com fim no futuro (e travaria a edição deles).
        if (saindo && input.dataSaida && input.dataSaida.getTime() > hoje().getTime()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.SAIDA_NO_FUTURO, "SAIDA_NO_FUTURO");
        }
        if (input.motivoSaida !== undefined && input.motivoSaida !== null && typeof input.motivoSaida !== "string") {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.MOTIVO_SAIDA_OBRIGATORIO, "MOTIVO_SAIDA_OBRIGATORIO");
        }
        const motivoInformado = (input.motivoSaida ?? "").trim();
        const entrandoNaSaida = !STATUS_DE_SAIDA.includes(atual.status) && saindo;
        if (entrandoNaSaida && !motivoInformado) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.MOTIVO_SAIDA_OBRIGATORIO, "MOTIVO_SAIDA_OBRIGATORIO");
        }
        const dataSaida = saindo ? (input.dataSaida ?? atual.dataSaida ?? hoje()) : null;
        const motivoSaida = saindo ? motivoInformado || atual.motivoSaida : null;
        // O fim do período de trainee vale só na passagem de Trainee para Ativo.
        const fimTrainee = atual.status === StatusPessoa.TRAINEE && input.status === StatusPessoa.ATIVO ? hoje() : undefined;
        // Volta à EJ: área e cargo conferidos antes de gravar o status.
        const voltando = !STATUS_NA_EJ.includes(atual.status) && STATUS_NA_EJ.includes(input.status);
        const periodos = new GerirPeriodosArea(factory);
        const areaECargo = voltando
            ? await periodos.conferirEntrada({ codigoArea: input.codigoArea, codigoCargo: input.codigoCargo }, quem)
            : null;
        const usuario = atual.copiar({ status: input.status, dataSaida, motivoSaida, fimTrainee });
        await usuarios.editar(usuario);
        if (voltando) await periodos.abrir(usuario, areaECargo, hoje(), quem);

        let participacoesEncerradas = 0;
        let periodosEncerrados = 0;
        let revogarGoogle = async () => {};
        // Quem fica sem acesso (saída) tem as sessões encerradas na hora e perde a conta Google conectada.
        if (!usuario.ativo) {
            await encerrarTodasAsSessoes(factory, usuario.codigo);
        }
        if (!usuario.ativo || saindo) {
            revogarGoogle = await removerContaGoogle(factory, usuario.codigo);
        }
        if (saindo) {
            // Quem sai deixa as áreas na data de saída, mesmo mantendo as participações (spec 23, seção 5.2).
            periodosEncerrados = await factory.criarPeriodoAreaRepository().encerrarAbertosDe(usuario.codigo, dataSaida!);
            if (input.encerrarParticipacoes !== false) {
                const projetos = factory.criarProjetoRepository();
                for (const projeto of await projetos.listarPorMembro(usuario.codigo)) {
                    const aberta = projeto.participacaoAtivaDe(usuario.codigo);
                    if (!aberta) continue;
                    const saida = dataSaida!.getTime() < aberta.dataEntrada.getTime() ? aberta.dataEntrada : dataSaida!;
                    await projetos.editar(
                        projeto.copiar({
                            participacoes: projeto.participacoes.map((p) =>
                                p.codigo === aberta.codigo ? p.copiar({ dataSaida: saida }) : p,
                            ),
                        }),
                    );
                    participacoesEncerradas += 1;
                }
            }
        }
        return { saida: { usuario, participacoesEncerradas, periodosEncerrados }, revogarGoogle };
    }
}
