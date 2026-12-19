import { compare, hash } from "bcrypt";
import { randomBytes } from "crypto";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import UsuarioRepositoryInterface from "../../domain/interfaces/UsuarioRepositoryInterface";
import LoginUsuarioInput from "./LoginUsuarioInput";
import LoginUsuarioOutput from "./LoginUsuarioOutput";
import { emitirLembrete, emitirSessao, revogarLembrete } from "./emitirSessao";
import { ErroNaoAutorizado } from "../../shared/erros/ErroNaoAutorizado";
import { ErroMuitasTentativas } from "../../shared/erros/ErroMuitasTentativas";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { LimiteTentativas } from "../../shared/seguranca/limiteTentativas";

export const MENSAGEM_CREDENCIAIS_INVALIDAS = MENSAGENS_DE_ERRO.AUTENTICACAO.CREDENCIAIS_INVALIDAS;

const QUINZE_MINUTOS = 15 * 60 * 1000;
/** Maior e-mail que existe (RFC 5321). Acima disso não é conta nossa: nem vai ao banco. */
const TAMANHO_MAXIMO_EMAIL = 254;

/**
 * Hash de uma senha que ninguém conhece, com o mesmo custo dos hashes de verdade. O login confere a senha contra
 * ele quando a conta não existe, está inativa ou ainda não tem senha: assim a resposta demora o mesmo tanto e o
 * tempo não revela quais e-mails têm conta (teste de invasão de 18/12/2026: 69 ms contra 4 ms).
 */
let hashFicticio: Promise<string> | null = null;
function obterHashFicticio(): Promise<string> {
    hashFicticio ??= hash(randomBytes(24).toString("base64"), 10);
    return hashFicticio;
}

/**
 * Limites do login (auditoria de 13/11/2026). Por e-mail + IP: 5 erros em 15 min bloqueiam
 * aquele par, sem trancar a pessoa de verdade, que entra de outro lugar. Por IP: 30 erros em
 * 15 min, contra quem testa muitos e-mails. Só falhas contam; login certo zera o par.
 *
 * Por conta (teste de invasão de 18/12/2026): 20 erros em 15 min no mesmo e-mail, vindos de qualquer endereço,
 * param as tentativas naquela conta. Sem isso, muitos endereços testavam senhas da mesma pessoa sem parar. O número
 * é alto de propósito (quatro endereços diferentes errando até o limite de cada um), porque o bloqueio também
 * segura a própria pessoa: ela entra pelo "Esqueci a senha", que zera a contagem, ou espera a janela. A chave é o
 * e-mail digitado, exista a conta ou não, para a resposta não revelar quais e-mails têm conta.
 */
export interface LimitesLogin {
    porEmailEIp: LimiteTentativas;
    porIp: LimiteTentativas;
    porConta: LimiteTentativas;
}

export const ERROS_POR_CONTA = 20;

export function criarLimitesLogin(): LimitesLogin {
    return {
        porEmailEIp: new LimiteTentativas(5, QUINZE_MINUTOS),
        porIp: new LimiteTentativas(30, QUINZE_MINUTOS),
        porConta: new LimiteTentativas(ERROS_POR_CONTA, QUINZE_MINUTOS),
    };
}

/**
 * RF-001: login por e-mail e senha, com token de acesso e refresh token. Uma conta lembrada por
 * navegador: login certo sempre revoga o lembrete do cookie recebido; com `manterConectado`, emite outro.
 */
export default class LoginUsuario {
    readonly usuarioRepository: UsuarioRepositoryInterface;

    constructor(
        private readonly repositoryFactory: RepositoryFactoryInterface,
        private readonly limites: LimitesLogin = criarLimitesLogin(),
    ) {
        this.usuarioRepository = repositoryFactory.criarUsuarioRepository();
    }

    async execute(input: LoginUsuarioInput, ip = "desconhecido", lembreteAnterior?: string | null): Promise<LoginUsuarioOutput> {
        const email = String(input.email ?? "")
            .trim()
            .toLowerCase();
        const chavePar = `${email}|${ip}`;
        const espera = Math.max(
            this.limites.porEmailEIp.segundosBloqueado(chavePar),
            this.limites.porIp.segundosBloqueado(ip),
            this.limites.porConta.segundosBloqueado(email),
        );
        if (espera > 0) {
            const minutos = Math.ceil(espera / 60);
            throw new ErroMuitasTentativas(
                `Muitas tentativas de login. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`,
                espera,
            );
        }

        // A tentativa conta antes de conferir a senha: a conferência leva uns 70 ms, e uma rajada simultânea passava
        // inteira pelo limite (todas viam a contagem antiga). Quem acerta tem a sua desfeita logo abaixo.
        this.limites.porEmailEIp.registrarFalha(chavePar);
        this.limites.porIp.registrarFalha(ip);
        this.limites.porConta.registrarFalha(email);

        const usuario = email.length <= TAMANHO_MAXIMO_EMAIL ? await this.usuarioRepository.buscarPorEmail(email) : null;
        // Mesma mensagem (e o mesmo tempo) para e-mail inexistente, senha errada e pessoa sem acesso (CT-001).
        const podeEntrar = !!usuario?.ativo && !!usuario.senha;
        const confere = await compare(String(input.senha ?? ""), podeEntrar ? usuario.senha : await obterHashFicticio());
        const senhaConfere = podeEntrar && confere;
        if (!usuario || !senhaConfere) throw new ErroNaoAutorizado(MENSAGEM_CREDENCIAIS_INVALIDAS);

        // A sessão nasce com a pessoa travada e a senha conferida de novo: quem troca a senha (ou é inativado)
        // enquanto este login confere a senha antiga encerra as sessões antes ou depois, nunca no meio.
        const sessao = await this.repositoryFactory.emTransacao(async (f): Promise<LoginUsuarioOutput | null> => {
            const usuarios = f.criarUsuarioRepository();
            await usuarios.travar(usuario.codigo);
            const atual = await usuarios.buscarPorCodigo(usuario.codigo);
            if (!atual?.ativo || atual.senha !== usuario.senha) return null;
            const nova = await emitirSessao(f, atual);
            return input.manterConectado === true ? { ...nova, lembrete: await emitirLembrete(f, atual) } : nova;
        });
        if (!sessao) throw new ErroNaoAutorizado(MENSAGEM_CREDENCIAIS_INVALIDAS);

        this.limites.porEmailEIp.limpar(chavePar);
        this.limites.porConta.limpar(email);
        this.limites.porIp.desfazerFalha(ip);
        await revogarLembrete(this.repositoryFactory, lembreteAnterior);
        return sessao;
    }
}
