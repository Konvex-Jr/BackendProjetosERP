import StatusPessoa from "../../domain/enum/StatusPessoa";
import SenioridadeUsuario from "../../domain/entity/SenioridadeUsuario";
import { EntradaPerfilPessoa } from "./dadosPessoa";

export default interface CriarUsuarioInput extends EntradaPerfilPessoa {
    nome: string;
    email: string;
    senioridade?: SenioridadeUsuario | null;
    /** Mantido por compatibilidade; prefira `status`. */
    ativo?: boolean;
    /** Ativo ou Trainee (padrão: Ativo). */
    status?: StatusPessoa;
    /** Sessão 37: área e cargo atuais; sem os dois, Assessor na área obrigatória (a rota exige os dois). */
    codigoArea?: string | null;
    codigoCargo?: string | null;
}
