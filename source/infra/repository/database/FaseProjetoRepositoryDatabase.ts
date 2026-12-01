import FaseProjeto from "../../../domain/entity/FaseProjeto";
import { CorColuna } from "../../../domain/enum/ColunaProjeto";
import FaseProjetoRepositoryInterface from "../../../domain/interfaces/FaseProjetoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";
import { ErroConflito } from "../../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

/** As fases atuais são exatamente as que quem edita viu? */
export const mesmasFases = (atuais: string[], esperadas: string[]) =>
    atuais.length === new Set(esperadas).size && atuais.every((c) => esperadas.includes(c));

export default class FaseProjetoRepositoryDatabase implements FaseProjetoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async listarDoProjeto(codigoProjeto: string): Promise<FaseProjeto[]> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo, nome, entrega, cor, ordem FROM fases_projeto WHERE projeto_codigo = $1 ORDER BY ordem, nome",
            [codigoProjeto],
        );
        return linhas.map((l: any) => new FaseProjeto(l.nome, l.entrega, l.cor as CorColuna, l.ordem, l.codigo));
    }

    async substituir(codigoProjeto: string, fases: FaseProjeto[], esperadas?: string[]): Promise<void> {
        await this.conexao.transacao(async (conexao) => {
            // Mesma trava do quadro (colunas): NO KEY UPDATE não briga com o KEY SHARE de quem grava tarefa.
            const projeto = await conexao.consultar("SELECT codigo FROM projetos WHERE codigo = $1 FOR NO KEY UPDATE", [codigoProjeto]);
            if (projeto.length === 0) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);

            const codigos = fases.map((f) => f.codigo);
            const alheias = await conexao.consultar(
                "SELECT 1 FROM fases_projeto WHERE codigo::text = ANY($1::text[]) AND projeto_codigo <> $2 LIMIT 1",
                [codigos, codigoProjeto],
            );
            if (alheias.length > 0) throw new ErroConflito(MENSAGENS_DE_ERRO.FASE.CRONOGRAMA_MUDOU, "CRONOGRAMA_MUDOU");
            if (esperadas) {
                const atuais = await conexao.consultar("SELECT codigo::text AS codigo FROM fases_projeto WHERE projeto_codigo = $1", [
                    codigoProjeto,
                ]);
                if (
                    !mesmasFases(
                        atuais.map((l: any) => l.codigo),
                        esperadas,
                    )
                ) {
                    throw new ErroConflito(MENSAGENS_DE_ERRO.FASE.CRONOGRAMA_MUDOU, "CRONOGRAMA_MUDOU");
                }
            }

            // O índice único de nome barra trocas diretas (A vira B e B vira A): as atuais saem do caminho primeiro.
            await conexao.consultar("UPDATE fases_projeto SET nome = 'tmp-' || codigo WHERE projeto_codigo = $1", [codigoProjeto]);
            // A chave da fase na tarefa não tem ação: as tarefas das fases que saem ficam sem fase antes do DELETE.
            await conexao.consultar(
                `UPDATE tarefas SET fase_codigo = NULL
                 WHERE projeto_codigo = $1 AND fase_codigo IS NOT NULL AND NOT (fase_codigo::text = ANY($2::text[]))`,
                [codigoProjeto, codigos],
            );
            await conexao.consultar("DELETE FROM fases_projeto WHERE projeto_codigo = $1 AND NOT (codigo::text = ANY($2::text[]))", [
                codigoProjeto,
                codigos,
            ]);
            for (let ordem = 0; ordem < fases.length; ordem++) {
                const f = fases[ordem];
                await conexao.consultar(
                    `INSERT INTO fases_projeto (codigo, projeto_codigo, nome, entrega, cor, ordem)
                     VALUES ($1, $2, $3, $4, $5, $6)
                     ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, entrega = EXCLUDED.entrega,
                                                        cor = EXCLUDED.cor, ordem = EXCLUDED.ordem`,
                    [f.codigo, codigoProjeto, f.nome, f.entrega, f.cor, ordem],
                );
            }
        });
    }
}
