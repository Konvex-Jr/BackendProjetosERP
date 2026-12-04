import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ConfigCertificado } from "../../domain/interfaces/ConfigCertificadoRepositoryInterface";
import { DadosCertificado, montarCertificado } from "../../domain/service/certificado";
import { hoje } from "../../shared/datas";
import StatusProjeto from "../../domain/enum/StatusProjeto";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirAutenticado, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const MSG = MENSAGENS_DE_ERRO.CERTIFICADO;

export type ItemCertificado = Pick<
    DadosCertificado,
    "codigoProjeto" | "projeto" | "classe" | "inicio" | "fim" | "horas" | "tarefasSemHoras"
>;

/**
 * Certificado por projeto (sessão 36): a própria pessoa, em projeto concluído e não geral de que participou
 * (equipe atual ou antiga). Sem permissão extra: é o certificado dela. Quem não participou recebe 404.
 */
export default class EmitirCertificado {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async listar(quem: UsuarioAutenticado | undefined | null): Promise<ItemCertificado[]> {
        const eu = exigirAutenticado(quem);
        const projetos = (await this.factory.criarProjetoRepository().listarPorMembro(eu.codigo)).filter(
            (p) => p.status === StatusProjeto.CONCLUIDO && !p.geralDaArea,
        );
        const tarefas = this.factory.criarTarefaRepository();
        const itens: ItemCertificado[] = [];
        for (const projeto of projetos) {
            const d = montarCertificado(projeto, await tarefas.listarPorProjeto(projeto.codigo), eu.codigo, hoje());
            if (!d) continue;
            const { codigoProjeto, projeto: nome, classe, inicio, fim, horas, tarefasSemHoras } = d;
            itens.push({ codigoProjeto, projeto: nome, classe, inicio, fim, horas, tarefasSemHoras });
        }
        return itens.sort((a, b) => b.fim.localeCompare(a.fim) || a.projeto.localeCompare(b.projeto, "pt-BR"));
    }

    async obter(codigo: string, quem: UsuarioAutenticado | undefined | null): Promise<DadosCertificado & ConfigCertificado> {
        const eu = exigirAutenticado(quem);
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(codigo);
        const participou = projeto?.participacoes.some((p) => p.usuario.codigo === eu.codigo);
        if (!projeto || projeto.geralDaArea || !participou) throw new ErroNaoEncontrado(MSG.NAO_ENCONTRADO);
        if (projeto.status !== StatusProjeto.CONCLUIDO) throw new ErroValidacao(MSG.PROJETO_NAO_CONCLUIDO, "PROJETO_NAO_CONCLUIDO");
        const config = await this.factory.criarConfigCertificadoRepository().obter();
        if (!config.presidenteNome || !config.orientadorNome) {
            throw new ErroValidacao(MSG.SEM_CONFIGURACAO, "CERTIFICADO_SEM_CONFIGURACAO");
        }
        const tarefas = await this.factory.criarTarefaRepository().listarPorProjeto(projeto.codigo);
        return { ...montarCertificado(projeto, tarefas, eu.codigo, hoje())!, ...config };
    }
}
