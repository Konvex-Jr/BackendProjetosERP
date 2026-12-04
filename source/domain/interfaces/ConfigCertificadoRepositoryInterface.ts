export interface ConfigCertificado {
    /** Nome impresso na linha de assinatura do presidente. Vazio = não informado. */
    presidenteNome: string;
    /** Nome impresso na linha de assinatura do professor orientador. Vazio = não informado. */
    orientadorNome: string;
}

export default interface ConfigCertificadoRepositoryInterface {
    obter(): Promise<ConfigCertificado>;
    salvar(config: ConfigCertificado): Promise<void>;
}
