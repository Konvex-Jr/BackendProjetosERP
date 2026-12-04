import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import Projeto from "../../domain/entity/Projeto";
import StatusProjeto from "../../domain/enum/StatusProjeto";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { exigirNaoGeral } from "./sincronizarGeral";
import GerirCertificados from "../certificados/GerirCertificados";

/**
 * RF-021: muda o status do projeto. Sem status informado, alterna entre
 * Em andamento e Concluído (comportamento original da tela).
 */
export default class AlternarStatusProjeto {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(codigo: string, status?: StatusProjeto): Promise<Projeto> {
        const projetos = this.factory.criarProjetoRepository();
        const p = await projetos.buscarPorCodigo(codigo);
        if (!p) throw new ErroNaoEncontrado("Projeto não encontrado.");
        exigirNaoGeral(p);
        if (status !== undefined && !Object.values(StatusProjeto).includes(status)) {
            throw new ErroValidacao("Status de projeto inválido.", "STATUS_PROJETO_INVALIDO");
        }
        const novo = status ?? (p.status === StatusProjeto.CONCLUIDO ? StatusProjeto.EM_EXECUCAO : StatusProjeto.CONCLUIDO);
        const editado = await projetos.editar(p.copiar({ status: novo }));
        // Sessão 36: concluir abre o lote de certificados; reabrir antes da assinatura do presidente cancela.
        await new GerirCertificados(this.factory).aoMudarStatus(p.status, editado);
        return editado;
    }
}
