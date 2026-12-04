export type TipoAvisoDePeriodo = "periodo_para_aprovar" | "periodo_aprovado" | "periodo_recusado";

export type TipoAvisoDeCertificado = "certificados_para_assinar" | "certificado_disponivel";

export type TipoAviso =
    | "tarefa_recebida"
    | "capacitacao_nova"
    | "tarefa_para_aprovar"
    | "tarefa_aprovada"
    | "tarefa_devolvida"
    | TipoAvisoDePeriodo
    | TipoAvisoDeCertificado;

export interface NovoAviso {
    codigoUsuario: string;
    tipo: TipoAviso;
    codigoTarefa: string | null;
    codigoCapacitacao: string | null;
    codigoAutor: string | null;
    /** Só nos avisos de pedido de período (sessão 34a); ausente = nulo. */
    codigoPedido?: string | null;
    /** Só nos avisos de certificado (sessão 36); ausente = nulo. */
    codigoLote?: string | null;
}

export interface RegistroAviso extends NovoAviso {
    codigo: string;
    codigoPedido: string | null;
    codigoLote: string | null;
    criadoEm: Date;
    lidoEm: Date | null;
}

export default interface AvisoRepositoryInterface {
    /** Ignora `tarefa_recebida` repetido enquanto o anterior (mesma pessoa e tarefa) não foi lido. Devolve os avisos gravados. */
    criarVarios(avisos: NovoAviso[]): Promise<NovoAviso[]>;
    /** Todos da pessoa, mais recentes primeiro. */
    listarDoUsuario(codigoUsuario: string): Promise<RegistroAviso[]>;
    /** Sem `codigos`: todos os não lidos da pessoa. Códigos de outra pessoa são ignorados. */
    marcarLidos(codigoUsuario: string, codigos?: string[]): Promise<void>;
    apagarLidosAntes(codigoUsuario: string, limite: Date): Promise<void>;
    /** Tira os avisos de um pedido de período (todos, ou só os do tipo informado), lidos ou não, de qualquer pessoa. */
    excluirDoPedido(codigoPedido: string, tipo?: TipoAviso): Promise<void>;
}
