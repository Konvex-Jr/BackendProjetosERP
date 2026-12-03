export interface GoogleConta {
    usuarioCodigo: string;
    email: string;
    /** Já cifrado por quem chama (`cifrar`); o repositório nunca cifra nem decifra. */
    refreshToken: string;
    conectadoEm: Date;
    precisaReconectar: boolean;
}

export default interface GoogleContaRepositoryInterface {
    buscar(usuarioCodigo: string): Promise<GoogleConta | null>;
    /** Insere ou troca a conta da pessoa e zera `precisaReconectar`. */
    salvar(conta: Omit<GoogleConta, "conectadoEm" | "precisaReconectar">): Promise<void>;
    marcarReconectar(usuarioCodigo: string): Promise<void>;
    /** Devolve a conta apagada (para revogar no Google depois) ou null se não havia. */
    apagar(usuarioCodigo: string): Promise<GoogleConta | null>;
    /** Grava o estado do consentimento e apaga os que passaram de 10 minutos. */
    criarEstado(estado: string, usuarioCodigo: string): Promise<void>;
    /** Uso único: devolve o código da pessoa e apaga; null se não existe ou passou de 10 minutos. */
    consumirEstado(estado: string): Promise<string | null>;
}
