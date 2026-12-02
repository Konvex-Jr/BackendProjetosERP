import Reuniao, { ParticipanteReuniao } from "../../domain/entity/Reuniao";
import Usuario from "../../domain/entity/Usuario";
import StatusTarefa from "../../domain/enum/StatusTarefa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { hoje as hojeEmSaoPaulo } from "../../shared/datas";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { FUSO_KONVEX_HORAS } from "../../domain/enum/TipoCapacitacao";
import { ErroGoogle } from "../../domain/interfaces/GoogleAgendaInterface";
import { idDoEvento, itensDoGoogle, ItemGoogle } from "../../infra/google/eventoGoogle";
import { acessoDe, marcarParaReconectar } from "../google/acessoGoogle";
import ReuniaoNoGoogle, {
    GoogleDaExclusao,
    GoogleDaReuniao,
    jaNoGoogle,
    LIMITE_GRAVACAO_GOOGLE_MS,
    mudancaAvisavel,
} from "./reuniaoNoGoogle";
import { acessoAoProjeto } from "../../shared/seguranca/visibilidadeProjetos";
import { Permissao, temPermissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const M = MENSAGENS_DE_ERRO.REUNIAO;
const A = MENSAGENS_DE_ERRO.AGENDA;
const DIA = 86_400_000;
export const MAXIMO_DIAS_AGENDA = 62;
/** Tempo total da leitura no Google (desenho 5.5): passou disso, a agenda do ERP segue e o Google vai como falhou. */
export const LIMITE_LEITURA_GOOGLE_MS = 8000;

export type SituacaoLeituraGoogle = "indisponivel" | "desconectado" | "reconectar" | "sem_acesso" | "falhou" | "ok";

export interface EntradaReuniao {
    titulo?: string;
    descricao?: string;
    data?: Date;
    hora?: string;
    duracaoMinutos?: number;
    local?: string;
    participantes?: unknown;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);
const nomeDe = (u: Usuario) => u.nomeExibicao || u.nome;

/**
 * Agenda unificada e reuniões (sessão 28b). A agenda junta, num período, as reuniões e os prazos
 * das tarefas da pessoa e todas as capacitações. Cada um vê a própria; quem tem agenda.gerirTodas
 * pode ver a de outra pessoa. Prazo de tarefa de projeto sem acesso completo aparece sem título.
 */
export default class GerirAgenda {
    private readonly limiteGoogleMs: number;
    /** Gravação das reuniões no Google de quem criou (sessão 34b); sempre depois de gravar no banco. */
    private readonly noGoogle: ReuniaoNoGoogle;

    constructor(
        private readonly factory: RepositoryFactoryInterface,
        opcoes: { limiteGoogleMs?: number; limiteGravacaoMs?: number } = {},
    ) {
        this.limiteGoogleMs = opcoes.limiteGoogleMs ?? LIMITE_LEITURA_GOOGLE_MS;
        this.noGoogle = new ReuniaoNoGoogle(factory, opcoes.limiteGravacaoMs ?? LIMITE_GRAVACAO_GOOGLE_MS);
    }

    /** Confere período e permissão e acha a pessoa dona da agenda (comum à agenda do ERP e à do Google). */
    private async validarConsulta(usuario: UsuarioAutenticado, de: Date, ate: Date, codigoPessoa?: string): Promise<Usuario> {
        if (ate.getTime() < de.getTime() || (ate.getTime() - de.getTime()) / DIA > MAXIMO_DIAS_AGENDA) {
            throw new ErroValidacao(A.PERIODO_INVALIDO, "AGENDA_PERIODO_INVALIDO");
        }
        const gestao = temPermissao(usuario, Permissao.AGENDA_GERIR_TODAS);
        const alvoCodigo = codigoPessoa || usuario.codigo;
        if (alvoCodigo !== usuario.codigo && !gestao) throw new ErroProibido(A.OUTRA_PESSOA);
        const alvo = await this.factory.criarUsuarioRepository().buscarPorCodigo(alvoCodigo);
        if (!alvo) throw new ErroNaoEncontrado(A.PESSOA_NAO_ENCONTRADA);
        return alvo;
    }

    async agenda(usuario: UsuarioAutenticado, de: Date, ate: Date, codigoPessoa?: string) {
        const alvo = await this.validarConsulta(usuario, de, ate, codigoPessoa);

        const [reunioes, tarefas, projetos, capacitacoes] = await Promise.all([
            this.factory.criarReuniaoRepository().listarDaPessoa(alvo.codigo, de, ate),
            this.factory.criarTarefaRepository().listarPorResponsavel(alvo.codigo),
            this.factory.criarProjetoRepository().listar(),
            this.factory.criarCapacitacaoRepository().listar(),
        ]);
        const porProjeto = new Map(projetos.map((p) => [p.codigo, p]));
        const hoje = hojeEmSaoPaulo();
        const noPeriodo = (d: Date) => d.getTime() >= de.getTime() && d.getTime() <= ate.getTime();

        const itens = [
            ...reunioes.map((r) => ({
                tipo: "reuniao" as const,
                codigo: r.codigo,
                titulo: r.titulo,
                data: dia(r.data),
                hora: r.hora,
                duracaoMinutos: r.duracaoMinutos,
                local: r.local,
            })),
            ...tarefas
                .filter((t) => noPeriodo(t.dataFim))
                .flatMap((t) => {
                    const projeto = porProjeto.get(t.projeto.codigo);
                    if (!projeto) return [];
                    const completo = acessoAoProjeto(usuario, projeto) === "completo";
                    const concluida = t.status === StatusTarefa.CONCLUIDA;
                    return [
                        {
                            tipo: "prazo" as const,
                            codigo: completo ? t.codigo : null,
                            titulo: completo ? t.titulo : null,
                            data: dia(t.dataFim),
                            projeto: { codigo: projeto.codigo, nome: projeto.nome },
                            concluida,
                            atrasada: !concluida && t.dataFim.getTime() < hoje.getTime(),
                        },
                    ];
                }),
            ...capacitacoes
                .filter((c) => noPeriodo(c.data))
                .map((c) => ({
                    tipo: "capacitacao" as const,
                    codigo: c.codigo,
                    titulo: c.titulo,
                    data: dia(c.data),
                    hora: c.hora,
                    duracaoHoras: c.duracaoHoras,
                    sala: c.sala,
                    inscrito: Boolean(c.inscricaoDe(alvo.codigo)),
                    ministra: c.instrutor.codigo === alvo.codigo,
                })),
        ].sort((a, b) => a.data.localeCompare(b.data) || ("hora" in a ? a.hora : "").localeCompare("hora" in b ? b.hora : ""));

        return { pessoa: { codigo: alvo.codigo, nome: nomeDe(alvo) }, de: dia(de), ate: dia(ate), itens };
    }

    /**
     * Eventos do Google da agenda de `codigoPessoa` (padrão: a de quem pede), com a chave de QUEM OLHA. Nada é
     * guardado. Sempre devolve a resposta; problema com o Google vai em `situacao`, sem texto nem dado da conta.
     */
    async google(
        usuario: UsuarioAutenticado,
        de: Date,
        ate: Date,
        codigoPessoa?: string,
    ): Promise<{ situacao: SituacaoLeituraGoogle; itens: ItemGoogle[]; cortado: boolean }> {
        const alvo = await this.validarConsulta(usuario, de, ate, codigoPessoa);
        const vazio = (situacao: SituacaoLeituraGoogle) => ({ situacao, itens: [] as ItemGoogle[], cortado: false });
        try {
            // Um prazo só para a leitura inteira: a renovação da chave gasta do mesmo tempo.
            const prazo = Date.now() + this.limiteGoogleMs;
            const acesso = await acessoDe(this.factory, usuario.codigo);
            if (acesso.situacao !== "ok") return vazio(acesso.situacao);
            const propria = alvo.codigo === usuario.codigo;
            // Reuniões do ERP que a agenda já mostra: o evento delas no Google não entra de novo.
            const reunioes = await this.factory.criarReuniaoRepository().listarDaPessoa(alvo.codigo, de, ate);
            const idsDoErp = new Set(reunioes.map((r) => idDoEvento(r.codigo)));
            try {
                // O Google trata os limites como instantes: vão o começo do dia `de` e o do dia seguinte a `ate`, ambos em São Paulo.
                const comecoEmSaoPaulo = (d: Date) => new Date(d.getTime() - FUSO_KONVEX_HORAS * 3_600_000);
                const { eventos, cortado } = await this.factory
                    .criarGoogleAgenda()
                    .listar(
                        acesso.accessToken!,
                        propria ? "primary" : alvo.email,
                        comecoEmSaoPaulo(de),
                        comecoEmSaoPaulo(new Date(ate.getTime() + DIA)),
                        Math.max(1, prazo - Date.now()),
                    );
                return { situacao: "ok", itens: itensDoGoogle(eventos, dia(de), dia(ate), { propria, idsDoErp }), cortado };
            } catch (erro) {
                if (erro instanceof ErroGoogle && erro.tipo === "reconectar") {
                    await marcarParaReconectar(this.factory, usuario.codigo);
                }
                throw erro;
            }
        } catch (erro) {
            return vazio(erro instanceof ErroGoogle ? erro.tipo : "falhou");
        }
    }

    /** A ficha nunca chama o Google: o campo `google` sai do estado gravado e da conta de quem criou. */
    async ficha(usuario: UsuarioAutenticado, codigo: string) {
        const r = await this.buscarVisivel(usuario, codigo);
        return this.resposta(usuario, r, await this.noGoogle.situacao(r));
    }

    async criar(usuario: UsuarioAutenticado, entrada: EntradaReuniao) {
        const criador = await this.factory.criarUsuarioRepository().buscarPorCodigo(usuario.codigo);
        if (!criador) throw new ErroNaoEncontrado(A.PESSOA_NAO_ENCONTRADA);
        const participantes = await this.lerParticipantes(entrada.participantes ?? [], []);
        // Quem cria sempre participa.
        if (!participantes.some((p) => p.codigo === criador.codigo)) {
            participantes.unshift({ codigo: criador.codigo, nome: nomeDe(criador), foto: criador.foto, email: criador.email });
        }
        const nova = new Reuniao({
            ...(this.definidos(entrada) as any),
            criadoPor: { codigo: criador.codigo, nome: nomeDe(criador) },
            participantes,
        });
        const criada = await this.factory.criarReuniaoRepository().criar(nova);
        // Só depois de gravada no ERP; quem criou acabou de criar, então a chave é a dele.
        const { estado, google } = await this.noGoogle.gravar(criada, true);
        return this.resposta(usuario, criada.com({ googleEstado: estado }), google);
    }

    async editar(usuario: UsuarioAutenticado, codigo: string, entrada: EntradaReuniao) {
        const atual = await this.buscarAlteravel(usuario, codigo);
        const alteracoes: Record<string, unknown> = this.definidos(entrada);
        if (entrada.participantes !== undefined) {
            const participantes = await this.lerParticipantes(entrada.participantes, atual.participantes);
            // Quem criou não sai da própria reunião.
            if (!participantes.some((p) => p.codigo === atual.criadoPor.codigo)) {
                const ja = atual.participantes.find((p) => p.codigo === atual.criadoPor.codigo);
                if (ja) participantes.unshift(ja);
            }
            alteracoes.participantes = participantes;
        }
        const nova = atual.com(alteracoes as any);
        const salva = await this.factory.criarReuniaoRepository().editar(nova);
        // Reunião nunca gravada não vai ao Google pela edição (desenho 5.10 item 2): só o POST .../google cria o evento.
        if (!jaNoGoogle(salva)) return this.resposta(usuario, salva, await this.noGoogle.situacao(salva));
        const { estado, google } = await this.noGoogle.gravar(salva, mudancaAvisavel(atual, salva));
        return this.resposta(usuario, salva.com({ googleEstado: estado }), google);
    }

    /** Sai do ERP de qualquer jeito; depois, se já estava no Google, apaga o evento na agenda de quem criou. */
    async excluir(usuario: UsuarioAutenticado, codigo: string): Promise<{ google: GoogleDaExclusao }> {
        const atual = await this.buscarAlteravel(usuario, codigo);
        await this.factory.criarReuniaoRepository().excluir(codigo);
        return { google: await this.noGoogle.excluir(atual) };
    }

    /** Grava ou regrava no Google de quem criou (tentar de novo, ou reunião criada antes de conectar). Convida de novo. */
    async gravarNoGoogle(usuario: UsuarioAutenticado, codigo: string) {
        const atual = await this.buscarAlteravel(usuario, codigo);
        const { estado, google } = await this.noGoogle.gravar(atual, true);
        return this.resposta(usuario, atual.com({ googleEstado: estado }), google);
    }

    private definidos(entrada: EntradaReuniao): Record<string, unknown> {
        return Object.fromEntries(Object.entries(entrada).filter(([k, v]) => v !== undefined && k !== "participantes"));
    }

    private podeAlterar(usuario: UsuarioAutenticado, r: Reuniao): boolean {
        return r.criadoPor.codigo === usuario.codigo || temPermissao(usuario, Permissao.AGENDA_GERIR_TODAS);
    }

    /** Quem não participa e não é da gestão recebe 404, como se a reunião não existisse. */
    private async buscarVisivel(usuario: UsuarioAutenticado, codigo: string): Promise<Reuniao> {
        const r = await this.factory.criarReuniaoRepository().buscarPorCodigo(codigo);
        if (!r || !(r.participa(usuario.codigo) || temPermissao(usuario, Permissao.AGENDA_GERIR_TODAS)))
            throw new ErroNaoEncontrado(M.NAO_ENCONTRADA);
        return r;
    }

    private async buscarAlteravel(usuario: UsuarioAutenticado, codigo: string): Promise<Reuniao> {
        const r = await this.buscarVisivel(usuario, codigo);
        if (!this.podeAlterar(usuario, r)) throw new ErroProibido(M.SEM_PERMISSAO);
        return r;
    }

    /**
     * Lista de códigos, sem repetir. Só quem é novo na lista precisa estar ativo na EJ: quem já
     * participava e saiu da EJ pode continuar (a regra só vale para o que muda).
     */
    private async lerParticipantes(valor: unknown, atuais: ParticipanteReuniao[]): Promise<ParticipanteReuniao[]> {
        if (!Array.isArray(valor) || valor.some((c) => typeof c !== "string")) {
            throw new ErroValidacao(M.PARTICIPANTES_INVALIDOS, "PARTICIPANTES_INVALIDOS");
        }
        const codigos = [...new Set(valor as string[])];
        const usuarios = this.factory.criarUsuarioRepository();
        const lista: ParticipanteReuniao[] = [];
        for (const codigo of codigos) {
            const ja = atuais.find((p) => p.codigo === codigo);
            if (ja) {
                lista.push(ja);
                continue;
            }
            const u = await usuarios.buscarPorCodigo(codigo);
            if (!u || !u.naEj) throw new ErroValidacao(M.PARTICIPANTE_INVALIDO, "PARTICIPANTE_INVALIDO");
            lista.push({ codigo: u.codigo, nome: nomeDe(u), foto: u.foto, email: u.email });
        }
        return lista;
    }

    private resposta(usuario: UsuarioAutenticado, r: Reuniao, google: GoogleDaReuniao) {
        return {
            codigo: r.codigo,
            titulo: r.titulo,
            descricao: r.descricao,
            data: dia(r.data),
            hora: r.hora,
            inicio: r.inicio,
            duracaoMinutos: r.duracaoMinutos,
            local: r.local,
            criadoPor: r.criadoPor,
            participantes: r.participantes,
            podeAlterar: this.podeAlterar(usuario, r),
            google,
            googleEstado: r.googleEstado,
        };
    }
}
