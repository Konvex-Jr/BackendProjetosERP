/** Sessão 29b: chaves de ajuda do Dash que cada pessoa já viu (boas-vindas, passeio de cada tela...). */
export default interface AjudaRepositoryInterface {
    /** Em ordem alfabética. */
    listarVistas(usuario: string): Promise<string[]>;
    /** Marcar de novo não muda nada. */
    marcarVista(usuario: string, chave: string): Promise<void>;
    limparVistas(usuario: string): Promise<void>;
}
