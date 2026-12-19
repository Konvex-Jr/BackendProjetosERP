import { v4 as uuid } from "uuid";
import StatusPessoa, { STATUS_COM_ACESSO, STATUS_NA_EJ } from "../enum/StatusPessoa";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import SenioridadeUsuario from "./SenioridadeUsuario";
import { aniversarioDe } from "../service/aniversario";

/** Sessão 37: a área e o cargo atuais (o período aberto); a gestão muda no cadastro. */
export interface AreaAtual {
    codigo: string;
    nome: string;
}

export interface CargoAtual {
    codigo: string;
    nome: string;
    posicao: number;
}

/** Campos do perfil da pessoa além dos dados de acesso (RF-010). */
export interface DetalhesPessoa {
    status?: StatusPessoa;
    nomeExibicao?: string | null;
    /** Nome do arquivo WebP da foto; só a rota de foto grava (nunca vem da edição do perfil). */
    foto?: string | null;
    telefone?: string | null;
    linkedinUrl?: string | null;
    /** Link do GitHub (sessão 13). */
    githubUrl?: string | null;
    curso?: string | null;
    /** E-mail pessoal (opcional, visível a todos; sessão 25b). */
    emailPessoal?: string | null;
    /** Motivo da saída; só a mudança de status grava. Não sai no `toJSON` (só a gestão de pessoas vê). */
    motivoSaida?: string | null;
    /** Quer receber os avisos de tarefa por e-mail (padrão sim); só definirAvisosEmail grava (sessão 32c). */
    avisosEmail?: boolean;
    /** Dia em que deixou de ser trainee. */
    fimTrainee?: Date | null;
    /** Ingresso na faculdade, `AAAA/1` ou `AAAA/2` (conferido em dadosPessoa; sessão 25b). */
    ingresso?: string | null;
    /** Vêm do período aberto (preencherAreasAtuais); só a gestão muda, pelo cadastro (sessão 37). */
    areaAtual?: AreaAtual | null;
    cargoAtual?: CargoAtual | null;
    /** Sessão 32a: o cargo que a tela mostra (nome e área); vem do período aberto, como `areaAtual`. */
    cargoExibido?: { nome: string; area: string } | null;
    dataEntrada?: Date | null;
    dataSaida?: Date | null;
    bio?: string | null;
    /** Data de nascimento (sessão 34a). Só sai nas respostas para a própria pessoa e para quem gere o cadastro dela. */
    nascimento?: Date | null;
    /** Dia (`AAAA-MM-DD`) em que viu a tela de parabéns pela última vez; só `marcarParabensVisto` grava. */
    parabensVistoEm?: string | null;
}

export const URL_VALIDA = /^https?:\/\/\S+$/i;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Pessoa da Konvex e, ao mesmo tempo, usuário do sistema. Nunca é excluída (ADR-006):
 * a saída muda o status para Inativo.
 */
export default class Usuario {
    readonly codigo: string;
    readonly nome: string;
    readonly email: string;
    readonly senioridade: SenioridadeUsuario | null;
    /** Derivado do status: pode entrar no sistema (ver STATUS_COM_ACESSO). */
    readonly ativo: boolean;
    /** Derivado do status: está na EJ (Ativo ou Trainee), com ou sem acesso. */
    readonly naEj: boolean;
    readonly senha: string;
    readonly status: StatusPessoa;
    readonly nomeExibicao: string | null;
    readonly foto: string | null;
    readonly avisosEmail: boolean;
    readonly telefone: string | null;
    readonly linkedinUrl: string | null;
    readonly githubUrl: string | null;
    readonly curso: string | null;
    readonly emailPessoal: string | null;
    readonly motivoSaida: string | null;
    readonly fimTrainee: Date | null;
    readonly ingresso: string | null;
    readonly areaAtual: AreaAtual | null;
    readonly cargoAtual: CargoAtual | null;
    readonly cargoExibido: { nome: string; area: string } | null;
    readonly dataEntrada: Date | null;
    readonly dataSaida: Date | null;
    readonly bio: string | null;
    readonly nascimento: Date | null;
    readonly parabensVistoEm: string | null;

    constructor(
        nome: string,
        email: string,
        ativo: boolean,
        senha: string,
        senioridade: SenioridadeUsuario | null = null,
        codigo?: string,
        detalhes: DetalhesPessoa = {},
    ) {
        this.codigo = codigo ?? uuid();
        this.nome = nome;
        this.email = email;
        this.senha = senha;
        this.senioridade = senioridade;
        // O status manda; o parâmetro `ativo` só decide quando o status não é informado.
        this.status = detalhes.status ?? (ativo ? StatusPessoa.ATIVO : StatusPessoa.INATIVO);
        this.ativo = STATUS_COM_ACESSO.includes(this.status);
        this.naEj = STATUS_NA_EJ.includes(this.status);
        this.nomeExibicao = textoOuNulo(detalhes.nomeExibicao);
        this.foto = textoOuNulo(detalhes.foto);
        this.avisosEmail = detalhes.avisosEmail ?? true;
        this.telefone = textoOuNulo(detalhes.telefone);
        this.linkedinUrl = textoOuNulo(detalhes.linkedinUrl);
        this.githubUrl = textoOuNulo(detalhes.githubUrl);
        this.curso = textoOuNulo(detalhes.curso);
        const emailPessoal = textoOuNulo(detalhes.emailPessoal);
        this.emailPessoal = emailPessoal ? emailPessoal.toLowerCase() : null;
        this.motivoSaida = textoOuNulo(detalhes.motivoSaida);
        this.fimTrainee = detalhes.fimTrainee ?? null;
        this.ingresso = textoOuNulo(detalhes.ingresso);
        this.areaAtual = detalhes.areaAtual ?? null;
        this.cargoAtual = detalhes.cargoAtual ?? null;
        this.cargoExibido = detalhes.cargoExibido ?? null;
        this.dataEntrada = detalhes.dataEntrada ?? null;
        this.dataSaida = detalhes.dataSaida ?? null;
        this.bio = textoOuNulo(detalhes.bio);
        this.nascimento = detalhes.nascimento ?? null;
        this.parabensVistoEm = detalhes.parabensVistoEm ?? null;

        this.validar();
    }

    /** Tem acesso mas ainda não definiu a senha (convite não usado). */
    get convitePendente(): boolean {
        return this.ativo && !this.senha;
    }

    /** Cria uma cópia com alterações, preservando o que não foi informado. */
    copiar(
        alteracoes: Partial<{
            nome: string;
            email: string;
            senha: string;
            senioridade: SenioridadeUsuario | null;
        }> &
            DetalhesPessoa = {},
    ): Usuario {
        // undefined = "não alterar"; null = "limpar o campo".
        const pick = <K extends keyof Usuario>(chave: K): any =>
            (alteracoes as any)[chave] !== undefined ? (alteracoes as any)[chave] : this[chave];
        return new Usuario(pick("nome"), pick("email"), this.ativo, pick("senha"), pick("senioridade"), this.codigo, {
            status: pick("status"),
            nomeExibicao: pick("nomeExibicao"),
            foto: pick("foto"),
            avisosEmail: pick("avisosEmail"),
            telefone: pick("telefone"),
            linkedinUrl: pick("linkedinUrl"),
            githubUrl: pick("githubUrl"),
            curso: pick("curso"),
            emailPessoal: pick("emailPessoal"),
            motivoSaida: pick("motivoSaida"),
            fimTrainee: pick("fimTrainee"),
            ingresso: pick("ingresso"),
            areaAtual: pick("areaAtual"),
            cargoAtual: pick("cargoAtual"),
            cargoExibido: pick("cargoExibido"),
            dataEntrada: pick("dataEntrada"),
            dataSaida: pick("dataSaida"),
            bio: pick("bio"),
            nascimento: pick("nascimento"),
            parabensVistoEm: pick("parabensVistoEm"),
        });
    }

    /** Mês e dia do aniversário (`MM-DD`): o que os outros podem ver. */
    get aniversario(): string | null {
        return aniversarioDe(this.nascimento);
    }

    /**
     * Resposta para a própria pessoa e para quem gere o cadastro dela: o `toJSON` mais a data de nascimento
     * (`AAAA-MM-DD`). O `toJSON` nunca manda o nascimento, porque a pessoa vai embutida em muitas respostas
     * (equipes, responsáveis, autores) e o ano não pode chegar a mais ninguém (spec 34a, seção 4).
     */
    comNascimento() {
        return { ...this.toJSON(), nascimento: this.nascimento ? this.nascimento.toISOString().slice(0, 10) : null };
    }

    /**
     * Sem o motivo da saída: só quem cuida do cadastro de pessoas recebe (as rotas de pessoas acrescentam para quem
     * tem `pessoas.gerir`). Teste de invasão de 18/12/2026: ele ia para qualquer pessoa logada, embutido em equipes,
     * responsáveis e autores.
     */
    toJSON() {
        return {
            codigo: this.codigo,
            nome: this.nome,
            email: this.email,
            senioridade: this.senioridade,
            ativo: this.ativo,
            naEj: this.naEj,
            convitePendente: this.convitePendente,
            status: this.status,
            nomeExibicao: this.nomeExibicao,
            foto: this.foto,
            avisosEmail: this.avisosEmail,
            telefone: this.telefone,
            linkedinUrl: this.linkedinUrl,
            githubUrl: this.githubUrl,
            curso: this.curso,
            emailPessoal: this.emailPessoal,
            fimTrainee: this.fimTrainee,
            ingresso: this.ingresso,
            areaAtual: this.areaAtual,
            cargoAtual: this.cargoAtual,
            cargoExibido: this.cargoExibido,
            dataEntrada: this.dataEntrada,
            dataSaida: this.dataSaida,
            bio: this.bio,
        };
    }

    private validar(): void {
        if (!this.nome || !this.nome.trim()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.VALIDACAO.NOME_OBRIGATORIO, "NOME_OBRIGATORIO");
        }

        if (!this.email || !this.email.trim()) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.VALIDACAO.EMAIL_OBRIGATORIO, "EMAIL_OBRIGATORIO");
        }

        if (!EMAIL_VALIDO.test(this.email.trim())) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.VALIDACAO.EMAIL_INVALIDO, "EMAIL_INVALIDO");
        }

        if (!Object.values(StatusPessoa).includes(this.status)) {
            throw new ErroValidacao("Status de pessoa inválido.", "STATUS_PESSOA_INVALIDO");
        }

        // Senioridade: CriarUsuario e EditarUsuario exigem de quem é cadastrado pela tela; a entidade não (sessão 31a:
        // sem perfil fixo, o admin inicial e quem vem de dados antigos ficam sem).

        for (const [campo, valor] of [
            ["do LinkedIn", this.linkedinUrl],
            ["do GitHub", this.githubUrl],
        ] as const) {
            if (valor && !URL_VALIDA.test(valor)) {
                throw new ErroValidacao(`O link ${campo} deve começar com http:// ou https://.`, "URL_INVALIDA");
            }
        }

        for (const data of [this.dataEntrada, this.dataSaida, this.fimTrainee, this.nascimento]) {
            if (data && Number.isNaN(data.getTime())) {
                throw new ErroValidacao("Datas de entrada e saída devem ser válidas.", "DATA_PESSOA_INVALIDA");
            }
        }

        if (this.emailPessoal && (this.emailPessoal.length > 254 || !EMAIL_VALIDO.test(this.emailPessoal))) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.EMAIL_PESSOAL_INVALIDO, "EMAIL_PESSOAL_INVALIDO");
        }

        if (this.motivoSaida && this.motivoSaida.length > 500) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.MOTIVO_SAIDA_LONGO, "MOTIVO_SAIDA_LONGO");
        }

        if (this.dataEntrada && this.dataSaida && this.dataSaida.getTime() < this.dataEntrada.getTime()) {
            throw new ErroValidacao("A data de saída não pode ser anterior à de entrada.", "PERIODO_PESSOA_INVALIDO");
        }
    }
}

function textoOuNulo(valor: string | null | undefined): string | null {
    if (valor === undefined || valor === null) return null;
    const texto = String(valor).trim();
    return texto ? texto : null;
}
