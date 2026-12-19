import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroNaoAutorizado } from "../../shared/erros/ErroNaoAutorizado";
import { emitirLembrete, emitirSessao, encerrarTodasAsSessoes, hashToken, Lembrete, Sessao } from "./emitirSessao";

/**
 * "Manter conectado" (sessão 25a): troca o lembrete do cookie por uma sessão de aba nova e um
 * lembrete novo com o mesmo prazo (15 dias do login, sem renovar). O lembrete usado é revogado;
 * reapresentar um já girado encerra todas as sessões da pessoa, como no refresh.
 */
export default class RetomarSessao {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(tokenLembrete: string | undefined): Promise<{ sessao: Sessao; lembrete: Lembrete }> {
        const expirada = () => new ErroNaoAutorizado("Sessão expirada. Entre novamente.");
        if (!tokenLembrete || typeof tokenLembrete !== "string") throw expirada();
        const tokens = this.factory.criarRefreshTokenRepository();
        const registro = await tokens.buscarPorHash(hashToken(tokenLembrete));
        // Refresh de aba não serve aqui (e não é revogado por isso).
        if (!registro || !registro.lembrar) throw expirada();

        if (registro.revogadoEm) {
            // Só o girado indica vazamento; revogado por logout, troca de senha ou inativação é só 401.
            if (registro.girado) await encerrarTodasAsSessoes(this.factory, registro.codigoUsuario);
            throw expirada();
        }
        if (registro.expiraEm.getTime() <= Date.now()) {
            await tokens.revogar(registro.codigo);
            throw expirada();
        }

        // Como na renovação: gira o lembrete e grava o novo e a sessão com a pessoa travada, para quem encerra
        // todas as sessões (troca de senha, link, inativação) pegar também o que nasce aqui.
        const resultado = await this.factory.emTransacao(async (f) => {
            const usuarios = f.criarUsuarioRepository();
            await usuarios.travar(registro.codigoUsuario);
            // Revoga antes de conferir a pessoa: o lembrete usado não vale de novo em nenhum caso.
            // Duas chamadas simultâneas com o mesmo token: só a primeira marca; a outra é reapresentação.
            if (!(await f.criarRefreshTokenRepository().girar(registro.codigo))) return "reapresentado" as const;
            const usuario = await usuarios.buscarPorCodigo(registro.codigoUsuario);
            if (!usuario || !usuario.ativo) return "sem-acesso" as const;
            const lembrete = await emitirLembrete(f, usuario, registro.expiraEm);
            return { sessao: await emitirSessao(f, usuario), lembrete };
        });
        if (resultado === "reapresentado") {
            const atual = await tokens.buscarPorHash(registro.tokenHash);
            if (atual?.girado) await encerrarTodasAsSessoes(this.factory, registro.codigoUsuario);
            throw expirada();
        }
        if (resultado === "sem-acesso") throw expirada();
        return resultado;
    }
}
