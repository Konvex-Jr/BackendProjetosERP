export interface RegistroRefreshToken {
    codigo: string;
    codigoUsuario: string;
    tokenHash: string;
    expiraEm: Date;
    revogadoEm: Date | null;
    /** "Manter conectado": o refresh vale 15 dias contados do login. */
    lembrar: boolean;
    /** Revogado por rotação (já foi trocado por outro). Só reapresentar um girado indica vazamento. */
    girado: boolean;
    /**
     * Código da sessão: nasce no login, na retomada ou no link de senha e segue nas renovações. Vai dentro do token
     * de acesso. Nulo no lembrete e nas sessões abertas antes da migração 043.
     */
    sessao?: string | null;
}

/** Guarda só o hash do refresh token, nunca o token em si. */
export default interface RefreshTokenRepositoryInterface {
    criar(registro: RegistroRefreshToken): Promise<void>;
    buscarPorHash(tokenHash: string): Promise<RegistroRefreshToken | null>;
    /** Marca como revogado; devolve false se já estava revogado (outra chamada chegou antes). */
    revogar(codigo: string): Promise<boolean>;
    /** Revoga na rotação e marca como girado; devolve false se já estava revogado. */
    girar(codigo: string): Promise<boolean>;
    revogarTodosDoUsuario(codigoUsuario: string): Promise<void>;
    /** Revoga o que ainda vale daquela sessão (saída): serve quando o token apresentado já foi trocado na renovação. */
    revogarSessao(sessao: string): Promise<void>;
    /**
     * A sessão foi encerrada (saída, troca de senha, inativação ou suspeita de vazamento)? Rotação não conta: o
     * token trocado na renovação fica revogado e girado, e a sessão segue.
     */
    sessaoEncerrada(sessao: string): Promise<boolean>;
}
