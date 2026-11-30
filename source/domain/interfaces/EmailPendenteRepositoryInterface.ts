export type TipoEmail =
    "tarefa_recebida" | "tarefa_para_aprovar" | "tarefa_aprovada" | "tarefa_devolvida" | "tarefa_vence_amanha" | "tarefa_atrasou";

export interface NovoEmail {
    codigoUsuario: string;
    tipo: TipoEmail;
    codigoTarefa: string;
    codigoAutor: string | null;
    /** Dia do prazo (sem horário). Só os e-mails de prazo têm. */
    diaPrazo: Date | null;
}

export interface EmailPendente extends NovoEmail {
    codigo: string;
    criadoEm: Date;
    tentativas: number;
}

export default interface EmailPendenteRepositoryInterface {
    /** E-mail de prazo repetido (mesmo tipo, tarefa, pessoa e dia) é ignorado. */
    enfileirar(itens: NovoEmail[]): Promise<void>;
    /** Não enviados e não descartados, mais antigos primeiro. No banco trava as linhas (chamar dentro de `emTransacao`). */
    pendentes(limite: number): Promise<EmailPendente[]>;
    marcarEnviado(codigo: string, agora: Date): Promise<void>;
    /** Soma 1 às tentativas, guarda o erro e devolve o total. */
    registrarFalha(codigo: string, erro: string): Promise<number>;
    descartar(codigo: string, agora: Date): Promise<void>;
    /** Apaga enviados ou descartados antes do limite. Devolve quantos. */
    apagarAntigos(limite: Date): Promise<number>;
}
