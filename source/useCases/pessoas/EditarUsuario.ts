import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Usuario from "../../domain/entity/Usuario";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirDominioKonvex, conferirCamposAlterados, resolverPerfilPessoa } from "./dadosPessoa";
import EditarUsuarioInput from "./EditarUsuarioInput";
import { removerContaGoogle } from "../google/acessoGoogle";
import GerirPeriodosArea from "./GerirPeriodosArea";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";

/**
 * RF-010: edita a pessoa. O status muda em AlterarStatusPessoa. Área e cargo (sessão 37) só com `gestor`
 * (PUT /usuarios/:codigo), na mesma transação: a pessoa fica travada até o COMMIT.
 */
export default class EditarUsuario {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    /**
     * `autoEdicao` (PUT /auth/perfil): a pessoa não escolhe senioridade, então não se exige uma.
     * Trocar o e-mail de login apaga a conta Google conectada (desenho 5.10, 10); a chave é revogada no
     * Google depois do COMMIT.
     */
    async execute(input: EditarUsuarioInput, opcoes: { autoEdicao?: boolean; gestor?: UsuarioAutenticado } = {}): Promise<Usuario> {
        let revogarGoogle = async () => {};
        const editado = await this.factory.emTransacao(async (tx) => {
            const r = await this.editar(tx, input, opcoes);
            revogarGoogle = r.revogarGoogle;
            return r.usuario;
        });
        await revogarGoogle();
        return editado;
    }

    private async editar(
        factory: RepositoryFactoryInterface,
        input: EditarUsuarioInput,
        opcoes: { autoEdicao?: boolean; gestor?: UsuarioAutenticado },
    ): Promise<{ usuario: Usuario; revogarGoogle: () => Promise<void> }> {
        if (input.avisosEmail !== undefined && typeof input.avisosEmail !== "boolean") {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.USUARIO.AVISOS_EMAIL_INVALIDO, "AVISOS_EMAIL_INVALIDO");
        }
        const usuarios = factory.criarUsuarioRepository();
        const atual = await usuarios.buscarPorCodigo(input.codigo);
        if (!atual) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);

        const email = String(input.email ?? atual.email)
            .trim()
            .toLowerCase();
        if (email !== atual.email) exigirDominioKonvex(email);
        const porEmail = await usuarios.buscarPorEmail(email);
        if (porEmail && porEmail.codigo !== atual.codigo) {
            throw new ErroConflito(MENSAGENS_DE_ERRO.USUARIO.EMAIL_JA_CADASTRADO, "EMAIL_JA_CADASTRADO");
        }

        let senioridade = atual.senioridade;
        if (input.senioridade?.codigo) {
            senioridade = await factory.criarSenioridadeRepository().buscarPorCodigo(input.senioridade.codigo);
            if (!senioridade) throw new ErroNaoEncontrado("Senioridade não encontrada.");
        }
        if (!senioridade && !opcoes.autoEdicao) {
            throw new ErroValidacao("Selecione uma senioridade cadastrada para o usuário.", "SENIORIDADE_OBRIGATORIA");
        }

        const detalhes = resolverPerfilPessoa(input);
        conferirCamposAlterados(atual, detalhes);
        const editado = atual.copiar({
            nome: input.nome !== undefined ? String(input.nome).trim() : undefined,
            email,
            senioridade: senioridade ?? undefined,
            ...detalhes,
        });
        await usuarios.editar(editado);
        if (opcoes.gestor && (input.codigoArea || input.codigoCargo)) {
            await new GerirPeriodosArea(factory).mudarAreaECargo(
                atual.codigo,
                { codigoArea: input.codigoArea, codigoCargo: input.codigoCargo },
                opcoes.gestor,
            );
        }
        const revogarGoogle = email !== atual.email.trim().toLowerCase() ? await removerContaGoogle(factory, atual.codigo) : async () => {};
        // O `editar` não grava a coluna: só a própria pessoa liga ou desliga (e só se mandou o campo).
        if (typeof input.avisosEmail === "boolean" && input.avisosEmail !== atual.avisosEmail) {
            await usuarios.definirAvisosEmail(atual.codigo, input.avisosEmail);
            return { usuario: editado.copiar({ avisosEmail: input.avisosEmail }), revogarGoogle };
        }
        return { usuario: editado, revogarGoogle };
    }
}
