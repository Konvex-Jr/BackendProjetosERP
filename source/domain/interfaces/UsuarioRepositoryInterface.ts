import Usuario from "../entity/Usuario";
import StatusPessoa from "../enum/StatusPessoa";

/** Filtros da lista de pessoas (RF-016). A área atual é filtrada em ListarUsuarios, depois de ler os períodos. */
export interface FiltroPessoas {
    status?: StatusPessoa[];
    busca?: string;
}

/** Pessoas da EJ (com ou sem acesso ao sistema). */
export default interface UsuarioRepositoryInterface {
    criar(usuario: Usuario): Promise<Usuario | null>;
    listar(filtro?: FiltroPessoas): Promise<Usuario[]>;
    buscarPorCodigo(codigo: string): Promise<Usuario | null>;
    buscarPorEmail(email: string): Promise<Usuario | null>;
    /** Grava todos os campos da pessoa. */
    editar(usuario: Usuario): Promise<Usuario>;
    /** Muda o status para Inativo. Pessoas nunca são excluídas (ADR-006). */
    desativar(codigo: string): Promise<void>;
    /** Grava a foto (ou `null`, para remover) e devolve a foto anterior. Só a rota de foto usa. */
    definirFoto(codigo: string, foto: string | null): Promise<string | null>;
    /** Liga ou desliga os avisos por e-mail. O `editar` não grava essa coluna: só a própria pessoa muda (PUT /auth/perfil). */
    definirAvisosEmail(codigo: string, avisosEmail: boolean): Promise<void>;
    /** Grava o dia (`AAAA-MM-DD`) em que a pessoa viu a tela de parabéns. O `editar` não grava essa coluna. */
    marcarParabensVisto(codigo: string, dia: string): Promise<void>;
    /** Trava a linha da pessoa até o fim da transação (`FOR UPDATE`): serializa gravações que dependem de uma conferência. */
    travar(codigo: string): Promise<void>;
}
