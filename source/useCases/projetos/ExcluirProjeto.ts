import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { excluirDadosDoProjeto } from "./excluirDadosDoProjeto";
import { exigirNaoGeral } from "./sincronizarGeral";

export default class ExcluirProjeto {
    constructor(private readonly factory: RepositoryFactoryInterface) {}
    /** Numa transação só (33d): uma falha no meio não deixa a exclusão pela metade; os arquivos saem depois do COMMIT. */
    async execute(codigo: string): Promise<void> {
        await this.factory.emTransacao(async (tx) => {
            const projetos = tx.criarProjetoRepository();
            const projeto = await projetos.buscarPorCodigo(codigo);
            if (!projeto) throw new ErroNaoEncontrado("Projeto não encontrado.");
            exigirNaoGeral(projeto);
            await projetos.travar(codigo);
            // Certificados (36): o lote que ainda espera o presidente some com o projeto; os assinados ficam.
            const lote = await tx.criarLoteCertificadoRepository().buscarAtivoDoProjeto(codigo);
            if (lote) await tx.criarLoteCertificadoRepository().cancelarSeAguardaPresidente(lote.codigo);
            await excluirDadosDoProjeto(tx, codigo);
        });
    }
}
