import FaseProjeto from "../../domain/entity/FaseProjeto";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirNaoGeral } from "./sincronizarGeral";

const ehObjeto = (valor: unknown): valor is Record<string, unknown> => typeof valor === "object" && valor !== null && !Array.isArray(valor);

/**
 * Sessão 33a: grava as fases do cronograma do projeto, na ordem enviada. Fase com `codigo` é a mesma;
 * sem `codigo` é nova; a que sumiu da lista é excluída e as tarefas dela ficam sem fase (feito no repositório).
 * Quem pode é decidido na rota.
 */
export default class GerirFasesProjeto {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async execute(input: { codigoProjeto: string; fases: unknown; conhecidas?: unknown }): Promise<FaseProjeto[]> {
        const projeto = await this.factory.criarProjetoRepository().buscarPorCodigo(input.codigoProjeto);
        if (!projeto) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
        exigirNaoGeral(projeto);

        const entradas = input.fases;
        if (!Array.isArray(entradas) || !entradas.every(ehObjeto)) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.FASES_INVALIDAS, "FASES_INVALIDAS");
        }

        const conhecidas = input.conhecidas;
        if (conhecidas !== undefined && (!Array.isArray(conhecidas) || !conhecidas.every((c) => typeof c === "string"))) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.FASES_INVALIDAS, "FASES_INVALIDAS");
        }

        const repo = this.factory.criarFaseProjetoRepository();
        const atuais = new Set((await repo.listarDoProjeto(projeto.codigo)).map((f) => f.codigo));
        const usados = new Set<string>();
        const nomes = new Set<string>();
        const finais = entradas.map((e, ordem) => {
            let codigo: string | undefined;
            if (e.codigo !== undefined && e.codigo !== null) {
                if (typeof e.codigo !== "string" || usados.has(e.codigo)) {
                    throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.FASES_INVALIDAS, "FASES_INVALIDAS");
                }
                // Código que não é de uma fase atual: quase sempre outra pessoa excluiu a fase enquanto esta editava.
                if (!atuais.has(e.codigo)) throw new ErroConflito(MENSAGENS_DE_ERRO.FASE.CRONOGRAMA_MUDOU, "CRONOGRAMA_MUDOU");
                usados.add(e.codigo);
                codigo = e.codigo;
            }
            if (e.entrega !== undefined && e.entrega !== null && typeof e.entrega !== "string") {
                throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.FASES_INVALIDAS, "FASES_INVALIDAS");
            }
            const fase = new FaseProjeto(e.nome as string, (e.entrega as string | null | undefined) ?? null, e.cor as any, ordem, codigo);
            const chave = fase.nome.toLocaleLowerCase("pt-BR");
            if (nomes.has(chave)) throw new ErroValidacao(MENSAGENS_DE_ERRO.FASE.NOME_REPETIDO(fase.nome), "FASE_NOME_REPETIDO");
            nomes.add(chave);
            return fase;
        });

        // Confere com o projeto travado que as fases atuais são as que a tela viu (`conhecidas`, front novo) ou as lidas
        // acima: outra pessoa pode ter criado ou excluído fase no meio (senão a fase criada sumiria em silêncio).
        await repo.substituir(projeto.codigo, finais, (conhecidas as string[] | undefined) ?? [...atuais]);
        return finais;
    }
}
