import SenioridadeUsuario from "../../domain/entity/SenioridadeUsuario";
import { EntradaPerfilPessoa } from "./dadosPessoa";

export default interface EditarUsuarioInput extends EntradaPerfilPessoa {
    codigo: string;
    nome?: string;
    email?: string;
    senioridade?: SenioridadeUsuario | null;
    /** Só o PUT /auth/perfil manda; a gestão não muda (sessão 32c). */
    avisosEmail?: unknown;
    /** Sessão 37: só a gestão (PUT /usuarios/:codigo); ausentes mantêm os atuais. */
    codigoArea?: string | null;
    codigoCargo?: string | null;
}
