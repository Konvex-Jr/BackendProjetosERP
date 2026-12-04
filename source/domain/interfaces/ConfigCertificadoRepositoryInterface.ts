/** Professor orientador que assina os certificados depois do presidente (sessão 36). Vazio = não informado. */
export interface ConfigCertificado {
    orientadorNome: string;
    /** Qualquer e-mail (não precisa ser da Konvex): recebe o link e o código de assinatura. */
    orientadorEmail: string;
}

export default interface ConfigCertificadoRepositoryInterface {
    obter(): Promise<ConfigCertificado>;
    salvar(config: ConfigCertificado): Promise<void>;
}
