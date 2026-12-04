export type SituacaoLote = "aguardando_presidente" | "aguardando_orientador" | "assinado" | "cancelado";

/** Assinatura eletrônica gravada (sessão 36): quem, quando e de que IP. */
export interface AssinaturaLote {
    nome: string;
    em: Date;
    ip: string | null;
}

/** Lote de certificados de um projeto concluído (sessão 36). */
export interface LoteCertificado {
    codigo: string;
    /** Nulo se o projeto foi excluído depois (os certificados continuam valendo). */
    codigoProjeto: string | null;
    projetoNome: string;
    situacao: SituacaoLote;
    criadoEm: Date;
    codigoPresidente: string | null;
    presidente: AssinaturaLote | null;
    /** Nome e e-mail do professor copiados ao presidente assinar; `em` e `ip` quando o professor assina. */
    orientadorNome: string | null;
    orientadorEmail: string | null;
    orientadorEm: Date | null;
    orientadorIp: string | null;
    tokenHash: string | null;
    tokenExpira: Date | null;
    codigoHash: string | null;
    codigoExpira: Date | null;
    codigoPedidoEm: Date | null;
    codigoErros: number;
    /** Códigos pedidos neste link (até 10; reenviar zera). */
    codigoPedidos: number;
}

/** Certificado congelado na assinatura do presidente. Datas em AAAA-MM-DD. */
export interface CertificadoCongelado {
    codigo: string;
    codigoLote: string;
    codigoUsuario: string | null;
    pessoa: string;
    projeto: string;
    classe: string | null;
    inicio: string;
    fim: string;
    horas: number;
    tarefasConcluidas: number;
    tarefasSemHoras: number;
    destaques: string[];
    validacao: string;
    hash: string;
}

export default interface LoteCertificadoRepositoryInterface {
    /** Cria o lote; devolve null se o projeto já tem um ativo (índice único parcial, concluir em paralelo). */
    criar(codigoProjeto: string, projetoNome: string): Promise<LoteCertificado | null>;
    /** Descarta só se ainda espera o presidente (UPDATE condicional: não apaga uma assinatura feita no meio). */
    cancelarSeAguardaPresidente(codigo: string): Promise<boolean>;
    buscar(codigo: string): Promise<LoteCertificado | null>;
    /** Lote não cancelado do projeto (no máximo um: índice único parcial). */
    buscarAtivoDoProjeto(codigoProjeto: string): Promise<LoteCertificado | null>;
    listarPorSituacao(situacao: SituacaoLote): Promise<LoteCertificado[]>;
    /** Lê travando a linha até o fim da transação (`FOR UPDATE`). Na memória só devolve. */
    travar(codigo: string): Promise<LoteCertificado | null>;
    salvar(lote: LoteCertificado): Promise<void>;
    /** Certificados congelados da pessoa (todos os lotes, inclusive de projeto excluído). */
    listarCertificadosDoUsuario(codigoUsuario: string): Promise<CertificadoCongelado[]>;
    buscarPorTokenHash(tokenHash: string): Promise<LoteCertificado | null>;
    inserirCertificados(certificados: CertificadoCongelado[]): Promise<void>;
    listarCertificadosDoLote(codigoLote: string): Promise<CertificadoCongelado[]>;
    buscarCertificado(codigo: string): Promise<CertificadoCongelado | null>;
    buscarPorValidacao(validacao: string): Promise<CertificadoCongelado | null>;
}
