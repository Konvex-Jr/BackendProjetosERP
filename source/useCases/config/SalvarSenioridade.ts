import SenioridadeUsuario from "../../domain/entity/SenioridadeUsuario";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { slug } from "../../shared/texto";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";

/**
 * ADR-007: cria uma senioridade ou altera nome e ordem.
 * O valor-hora fica para a fase 3, com vigência (RF-050, RN-08).
 */
export default class SalvarSenioridade {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(input: { codigo?: string; nome: string; ordem?: number }): Promise<SenioridadeUsuario> {
        const repo = this.factory.criarSenioridadeRepository();
        const ordem = input.ordem === undefined ? undefined : Number(input.ordem);
        if (ordem !== undefined && (!Number.isInteger(ordem) || ordem < 0 || ordem > 100)) {
            throw new ErroValidacao("A ordem deve ser um número inteiro entre 0 e 100.", "ORDEM_INVALIDA");
        }
        if (input.codigo) {
            const atual = await repo.buscarPorCodigo(input.codigo);
            if (!atual) throw new ErroNaoEncontrado("Senioridade não encontrada.");
            return repo.editar(
                new SenioridadeUsuario(atual.codigo, String(input.nome ?? "").trim(), atual.valorHora, ordem ?? atual.ordem),
            );
        }
        const nome = String(input.nome ?? "").trim();
        const codigo = slug(nome);
        if (!codigo) throw new ErroValidacao("O nome da senioridade é obrigatório.", "NOME_SENIORIDADE_OBRIGATORIO");
        return repo.criar(new SenioridadeUsuario(codigo, nome, 0, ordem ?? 0));
    }

    /** Exclui a senioridade que ninguém usa (ativos ou não); em uso = 409 com quantas pessoas (29/11). */
    async excluir(codigo: string): Promise<void> {
        const repo = this.factory.criarSenioridadeRepository();
        if (!(await repo.buscarPorCodigo(codigo))) throw new ErroNaoEncontrado("Senioridade não encontrada.");
        const usam = (await this.factory.criarUsuarioRepository().listar()).filter((u) => u.senioridade?.codigo === codigo).length;
        if (usam > 0) throw new ErroConflito(MENSAGENS_DE_ERRO.SENIORIDADE.EM_USO(usam), "SENIORIDADE_EM_USO");
        await repo.excluir(codigo);
    }
}
