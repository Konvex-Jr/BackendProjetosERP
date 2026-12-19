import { compare, hash } from "bcrypt";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { validarNovaSenha } from "../../shared/seguranca/regraSenha";
import { emitirLembrete, emitirSessao, encerrarTodasAsSessoes, hashToken, Lembrete, Sessao } from "./emitirSessao";

export interface SenhaAlterada {
    /** Sessão nova para a aba que trocou a senha; as demais caíram. */
    sessao: Sessao;
    /** Lembrete novo, quando o navegador tinha um "Manter conectado" válido desta pessoa (mesmo prazo). */
    lembrete: Lembrete | null;
    /**
     * O cookie recebido era um lembrete desta pessoa (valendo ou não). Só nesse caso a resposta mexe no cookie: o
     * navegador pode estar lembrando outra pessoa, que entrou noutra aba, e o cookie dela não é desta troca.
     */
    cookieEraDaPessoa: boolean;
}

/**
 * Troca a própria senha: confere a atual, aplica a regra nova e encerra todas as sessões abertas, inclusive os
 * tokens de acesso já emitidos (AuthExpress). Quem trocou segue com a sessão nova devolvida aqui.
 */
export default class AlterarSenha {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(
        input: { codigoUsuario: string; senhaAtual: unknown; novaSenha: unknown },
        tokenLembrete?: string | null,
    ): Promise<SenhaAlterada> {
        const usuarios = this.factory.criarUsuarioRepository();
        const usuario = await usuarios.buscarPorCodigo(input.codigoUsuario);
        if (!usuario) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);

        const confere = typeof input.senhaAtual === "string" && (await compare(input.senhaAtual, usuario.senha));
        if (!confere) throw new ErroValidacao("A senha atual não confere.", "SENHA_ATUAL_INCORRETA");

        const nova = validarNovaSenha(input.novaSenha);
        if (nova === input.senhaAtual) throw new ErroValidacao("A senha nova precisa ser diferente da atual.", "SENHA_IGUAL_ATUAL");

        const tokens = this.factory.criarRefreshTokenRepository();
        const lembrado = typeof tokenLembrete === "string" && tokenLembrete ? await tokens.buscarPorHash(hashToken(tokenLembrete)) : null;
        const cookieEraDaPessoa = !!lembrado && lembrado.lembrar && lembrado.codigoUsuario === usuario.codigo;
        const lembreteVale = cookieEraDaPessoa && !lembrado.revogadoEm && lembrado.expiraEm.getTime() > Date.now();

        const senha = await hash(nova, 10);
        const salvo = await usuarios.editar(usuario.copiar({ senha }));
        await encerrarTodasAsSessoes(this.factory, usuario.codigo);
        return {
            cookieEraDaPessoa,
            sessao: await emitirSessao(this.factory, salvo),
            lembrete: lembreteVale ? await emitirLembrete(this.factory, salvo, lembrado.expiraEm) : null,
        };
    }
}
