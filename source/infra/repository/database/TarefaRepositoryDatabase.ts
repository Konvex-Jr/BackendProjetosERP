import Tarefa from "../../../domain/entity/Tarefa";
import ItemChecklistTarefa from "../../../domain/entity/ItemChecklistTarefa";
import StatusTarefa from "../../../domain/enum/StatusTarefa";
import { fimDaSemana } from "../../../shared/datas";
import TarefaRepositoryInterface, { ContagemTarefas, TarefaNaLixeira } from "../../../domain/interfaces/TarefaRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";
import { dataParaSql, dataParaSqlOuNulo } from "../../database/conversoes";
import { carregarProjetos, carregarUsuarios } from "./carregadores";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { ErroConflito } from "../../../shared/erros/ErroConflito";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

const SELECT_TAREFA = `
    SELECT codigo, projeto_codigo, titulo, descricao, data_inicio, data_fim,
           status, data_conclusao, concluida_por_codigo, criada_por_codigo, coluna_codigo,
           fase_codigo, pronto_quando, horas_estimadas
    FROM tarefas
`;

/**
 * Tarefas no PostgreSQL. Responsáveis e checklist ficam em tabelas próprias e são regravados
 * por inteiro a cada edição (apaga e insere de novo, na mesma transação).
 */
export default class TarefaRepositoryDatabase implements TarefaRepositoryInterface {
    private readonly conexao: ConexaoBanco;

    constructor(conexao: ConexaoBanco) {
        this.conexao = conexao;
    }

    async criar(tarefa: Tarefa): Promise<Tarefa> {
        await this.conexao.transacao(async (conexao) => {
            await this.travarColuna(conexao, tarefa);
            await conexao.consultar(
                `INSERT INTO tarefas (codigo, projeto_codigo, titulo, descricao, data_inicio,
                                      data_fim, status, data_conclusao, concluida_por_codigo,
                                      criada_por_codigo, coluna_codigo, fase_codigo, pronto_quando, horas_estimadas, posicao)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                         (SELECT COALESCE(MAX(posicao) + 1, 0) FROM tarefas WHERE coluna_codigo = $11))`,
                [
                    tarefa.codigo,
                    tarefa.projeto.codigo,
                    tarefa.titulo,
                    tarefa.descricao,
                    dataParaSql(tarefa.dataInicio),
                    dataParaSql(tarefa.dataFim),
                    tarefa.status,
                    dataParaSqlOuNulo(tarefa.dataConclusao),
                    tarefa.concluidaPor?.codigo ?? null,
                    tarefa.criadaPor?.codigo ?? null,
                    tarefa.coluna.codigo,
                    tarefa.codigoFase,
                    tarefa.prontoQuando,
                    tarefa.horasEstimadas,
                ],
            );
            await this.gravarRelacionamentos(conexao, tarefa);
        });

        return tarefa;
    }

    async listar(opcoes: { semConcluidas?: boolean } = {}): Promise<Tarefa[]> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo FROM tarefas WHERE excluida_em IS NULL AND NOT ($1 AND status = 'concluida') ORDER BY posicao, data_fim",
            [opcoes.semConcluidas === true],
        );
        return this.carregar(linhas.map((l) => l.codigo));
    }

    async listarPorProjeto(codigoProjeto: string, opcoes: { comLixeira?: boolean } = {}): Promise<Tarefa[]> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo FROM tarefas WHERE projeto_codigo = $1 AND (excluida_em IS NULL OR $2) ORDER BY posicao, data_fim",
            [codigoProjeto, opcoes.comLixeira === true],
        );
        return this.carregar(
            linhas.map((l) => l.codigo),
            opcoes.comLixeira === true,
        );
    }

    async listarCodigosPorProjeto(codigoProjeto: string, opcoes: { ativas?: boolean } = {}): Promise<string[]> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo FROM tarefas WHERE projeto_codigo = $1 AND (excluida_em IS NULL OR NOT $2)",
            [codigoProjeto, opcoes.ativas === true],
        );
        return linhas.map((l) => l.codigo);
    }

    async contarPorProjetos(codigosProjetos: string[], hoje: Date): Promise<Map<string, ContagemTarefas>> {
        const mapa = new Map<string, ContagemTarefas>(
            codigosProjetos.map((c) => [c, { total: 0, concluidas: 0, atrasadas: 0, semana: 0 }]),
        );
        if (!codigosProjetos.length) return mapa;
        const linhas = await this.conexao.consultar(
            `SELECT projeto_codigo::text AS projeto, count(*)::int AS total,
                    count(*) FILTER (WHERE status = 'concluida')::int AS concluidas,
                    count(*) FILTER (WHERE status::text NOT IN ('concluida', 'analise') AND data_fim < $2::date)::int AS atrasadas,
                    count(*) FILTER (WHERE status::text NOT IN ('concluida', 'analise') AND data_fim >= $2::date AND data_fim <= $3::date)::int AS semana
             FROM tarefas WHERE projeto_codigo::text = ANY($1::text[]) AND excluida_em IS NULL
             GROUP BY projeto_codigo`,
            [codigosProjetos, dataParaSql(hoje), dataParaSql(fimDaSemana(hoje))],
        );
        for (const l of linhas) {
            mapa.set(l.projeto, { total: l.total, concluidas: l.concluidas, atrasadas: l.atrasadas, semana: l.semana });
        }
        return mapa;
    }

    async listarComPrazoEm(dias: Date[]): Promise<Tarefa[]> {
        if (!dias.length) return [];
        const linhas = await this.conexao.consultar(
            `SELECT codigo FROM tarefas
             WHERE excluida_em IS NULL AND status::text NOT IN ('concluida', 'analise') AND data_fim = ANY($1::date[])
             ORDER BY posicao, data_fim`,
            [dias.map(dataParaSql)],
        );
        return this.carregar(linhas.map((l) => l.codigo));
    }

    async listarPorResponsavel(codigoUsuario: string, opcoes: { semConcluidas?: boolean } = {}): Promise<Tarefa[]> {
        const linhas = await this.conexao.consultar(
            `SELECT t.codigo
             FROM tarefas t
             JOIN tarefa_responsaveis tr ON tr.tarefa_codigo = t.codigo
             WHERE tr.usuario_codigo = $1 AND t.excluida_em IS NULL AND NOT ($2 AND t.status = 'concluida')
             ORDER BY t.posicao, t.data_fim`,
            [codigoUsuario, opcoes.semConcluidas === true],
        );
        return this.carregar(linhas.map((l) => l.codigo));
    }

    async buscarPorCodigo(codigo: string): Promise<Tarefa | null> {
        const tarefas = await this.carregar([codigo]);
        return tarefas[0] ?? null;
    }

    async editar(tarefa: Tarefa): Promise<Tarefa> {
        await this.conexao.transacao(async (conexao) => {
            await this.travarColuna(conexao, tarefa);
            const linhas = await conexao.consultar(
                `UPDATE tarefas
                 SET titulo = $2, descricao = $3, data_inicio = $4, data_fim = $5,
                     status = $6, data_conclusao = $7, concluida_por_codigo = $8, coluna_codigo = $9,
                     fase_codigo = $10, pronto_quando = $11, horas_estimadas = $12,
                     -- Mudou de coluna: entra no fim da nova (sessão 32a).
                     posicao = CASE WHEN coluna_codigo IS NOT DISTINCT FROM $9::uuid THEN posicao
                                    ELSE (SELECT COALESCE(MAX(x.posicao) + 1, 0) FROM tarefas x WHERE x.coluna_codigo = $9::uuid) END
                 WHERE codigo = $1
                 RETURNING codigo`,
                [
                    tarefa.codigo,
                    tarefa.titulo,
                    tarefa.descricao,
                    dataParaSql(tarefa.dataInicio),
                    dataParaSql(tarefa.dataFim),
                    tarefa.status,
                    dataParaSqlOuNulo(tarefa.dataConclusao),
                    tarefa.concluidaPor?.codigo ?? null,
                    tarefa.coluna.codigo,
                    tarefa.codigoFase,
                    tarefa.prontoQuando,
                    tarefa.horasEstimadas,
                ],
            );

            if (linhas.length === 0) {
                throw new ErroNaoEncontrado("Tarefa não encontrada.");
            }

            await conexao.consultar("DELETE FROM tarefa_responsaveis WHERE tarefa_codigo = $1", [tarefa.codigo]);
            await conexao.consultar("DELETE FROM tarefa_checklist_itens WHERE tarefa_codigo = $1", [tarefa.codigo]);
            await conexao.consultar("DELETE FROM tarefa_requisitos WHERE tarefa_codigo = $1", [tarefa.codigo]);
            // Sessão 32b/33a: predecessora na lixeira não chega na tarefa lida; o vínculo com ela fica para quando voltar.
            await conexao.consultar(
                `DELETE FROM tarefa_dependencias td
                 WHERE td.tarefa_codigo = $1
                   AND NOT EXISTS (SELECT 1 FROM tarefas d WHERE d.codigo = td.depende_de_codigo AND d.excluida_em IS NOT NULL)`,
                [tarefa.codigo],
            );
            await this.gravarRelacionamentos(conexao, tarefa);
        });

        return tarefa;
    }

    async marcarItem(codigoTarefa: string, codigoItem: string, feito: boolean): Promise<boolean> {
        const linhas = await this.conexao.consultar(
            "UPDATE tarefa_checklist_itens SET feito = $1 WHERE codigo = $2 AND tarefa_codigo = $3 RETURNING codigo",
            [feito, codigoItem, codigoTarefa],
        );
        return linhas.length > 0;
    }

    async excluir(codigo: string): Promise<void> {
        const linhas = await this.conexao.consultar("DELETE FROM tarefas WHERE codigo = $1 RETURNING codigo", [codigo]);

        if (linhas.length === 0) {
            throw new ErroNaoEncontrado("Tarefa não encontrada.");
        }
    }

    async reservarColuna(codigoProjeto: string, codigoColuna: string): Promise<void> {
        await this.conexao.consultar("SELECT 1 FROM projetos WHERE codigo = $1 FOR KEY SHARE", [codigoProjeto]);
        await this.conexao.consultar("SELECT 1 FROM colunas_projeto WHERE codigo = $1 FOR NO KEY UPDATE", [codigoColuna]);
    }

    async posicionar(codigo: string, antesDe: string | null): Promise<void> {
        await this.conexao.transacao(async (conexao) => {
            const [tarefa] = await conexao.consultar("SELECT projeto_codigo, coluna_codigo FROM tarefas WHERE codigo = $1", [codigo]);
            if (!tarefa) throw new ErroNaoEncontrado("Tarefa não encontrada.");
            // Mesma ordem de travas da gravação de tarefa (projeto → coluna); a coluna fica presa enquanto renumera,
            // e dois arrastos na mesma coluna passam um de cada vez.
            await conexao.consultar("SELECT 1 FROM projetos WHERE codigo = $1 FOR KEY SHARE", [tarefa.projeto_codigo]);
            await conexao.consultar("SELECT 1 FROM colunas_projeto WHERE codigo = $1 FOR NO KEY UPDATE", [tarefa.coluna_codigo]);
            const linhas = await conexao.consultar(
                "SELECT codigo FROM tarefas WHERE coluna_codigo = $1 AND excluida_em IS NULL ORDER BY posicao, data_fim, codigo",
                [tarefa.coluna_codigo],
            );
            const ordem = reposicionar(
                linhas.map((l: any) => l.codigo as string),
                codigo,
                antesDe,
            );
            await conexao.consultar(
                `UPDATE tarefas t SET posicao = n.pos - 1
                   FROM unnest($1::uuid[]) WITH ORDINALITY AS n(codigo, pos)
                  WHERE t.codigo = n.codigo`,
                [ordem],
            );
        });
    }

    async moverParaLixeira(codigo: string, codigoUsuario: string, em: Date): Promise<void> {
        const linhas = await this.conexao.consultar(
            "UPDATE tarefas SET excluida_em = $2, excluida_por = $3 WHERE codigo = $1 AND excluida_em IS NULL RETURNING codigo",
            [codigo, em, codigoUsuario],
        );
        if (linhas.length === 0) throw new ErroNaoEncontrado("Tarefa não encontrada.");
    }

    async restaurar(codigo: string): Promise<void> {
        const linhas = await this.conexao.consultar(
            `UPDATE tarefas t
             SET excluida_em = NULL, excluida_por = NULL,
                 posicao = (SELECT COALESCE(MAX(x.posicao) + 1, 0) FROM tarefas x WHERE x.coluna_codigo = t.coluna_codigo AND x.codigo <> t.codigo)
             WHERE codigo = $1 AND excluida_em IS NOT NULL
             RETURNING codigo`,
            [codigo],
        );
        if (linhas.length === 0) throw new ErroNaoEncontrado("Tarefa não encontrada.");
    }

    async listarLixeira(codigoProjeto: string): Promise<TarefaNaLixeira[]> {
        const linhas = await this.conexao.consultar(
            `SELECT codigo, excluida_em, excluida_por FROM tarefas
             WHERE projeto_codigo = $1 AND excluida_em IS NOT NULL ORDER BY excluida_em DESC, codigo`,
            [codigoProjeto],
        );
        return this.naLixeira(linhas);
    }

    async buscarNaLixeira(codigo: string): Promise<TarefaNaLixeira | null> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo, excluida_em, excluida_por FROM tarefas WHERE codigo = $1 AND excluida_em IS NOT NULL",
            [codigo],
        );
        return (await this.naLixeira(linhas))[0] ?? null;
    }

    async listarCodigosNaLixeiraAntesDe(limite: Date): Promise<string[]> {
        const linhas = await this.conexao.consultar("SELECT codigo FROM tarefas WHERE excluida_em < $1 ORDER BY excluida_em", [limite]);
        return linhas.map((l: any) => l.codigo);
    }

    async travarNaLixeiraAntesDe(codigo: string, limite: Date): Promise<boolean> {
        const linhas = await this.conexao.consultar("SELECT 1 FROM tarefas WHERE codigo = $1 AND excluida_em < $2 FOR UPDATE", [
            codigo,
            limite,
        ]);
        return linhas.length > 0;
    }

    async travarStatus(codigo: string): Promise<StatusTarefa | null> {
        const linhas = await this.conexao.consultar(
            "SELECT status::text AS status FROM tarefas WHERE codigo = $1 AND excluida_em IS NULL FOR UPDATE",
            [codigo],
        );
        return linhas.length ? (linhas[0].status as StatusTarefa) : null;
    }

    private async naLixeira(linhas: any[]): Promise<TarefaNaLixeira[]> {
        const tarefas = new Map(
            (
                await this.carregar(
                    linhas.map((l) => l.codigo),
                    true,
                )
            ).map((t) => [t.codigo, t]),
        );
        return linhas
            .filter((l) => tarefas.has(l.codigo))
            .map((l) => ({ tarefa: tarefas.get(l.codigo)!, excluidaEm: l.excluida_em, codigoExcluidaPor: l.excluida_por }));
    }

    async excluirPorProjeto(codigoProjeto: string): Promise<void> {
        await this.conexao.consultar("DELETE FROM tarefas WHERE projeto_codigo = $1", [codigoProjeto]);
    }

    /**
     * Trava o projeto (FOR KEY SHARE) e depois a coluna da tarefa (FOR SHARE), e confere que o papel dela
     * ainda é o que o caso de uso viu. A gravação do quadro reescreve as colunas na própria transação: ou
     * espera esta tarefa, ou esta espera ela, e a tarefa nunca grava um status que o papel da coluna não
     * sustenta mais. Ordem projeto → coluna, a mesma de quem exclui o projeto (FOR UPDATE nele, e o DELETE
     * leva as colunas em cascata): na ordem contrária as duas transações podiam travar uma à outra (40P01).
     */
    private async travarColuna(conexao: ConexaoBanco, tarefa: Tarefa): Promise<void> {
        const projeto = await conexao.consultar("SELECT 1 FROM projetos WHERE codigo = $1 FOR KEY SHARE", [tarefa.projeto.codigo]);
        if (projeto.length === 0) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.PROJETO.NAO_ENCONTRADO);
        if (!tarefa.coluna) return;
        const linhas = await conexao.consultar("SELECT papel FROM colunas_projeto WHERE codigo = $1 FOR SHARE", [tarefa.coluna.codigo]);
        if (linhas.length === 0 || linhas[0].papel !== tarefa.coluna.papel) {
            throw new ErroConflito(MENSAGENS_DE_ERRO.COLUNA.QUADRO_MUDOU, "QUADRO_MUDOU");
        }
    }

    private async gravarRelacionamentos(conexao: ConexaoBanco, tarefa: Tarefa): Promise<void> {
        await conexao.consultar(
            `INSERT INTO tarefa_dependencias (tarefa_codigo, depende_de_codigo)
             SELECT $1::uuid, unnest($2::uuid[])
             ON CONFLICT DO NOTHING`,
            [tarefa.codigo, tarefa.dependeDe],
        );
        // Sessão 33b: a chave composta garante que o requisito é do projeto da tarefa.
        await conexao.consultar(
            `INSERT INTO tarefa_requisitos (tarefa_codigo, requisito_codigo, projeto_codigo)
             SELECT $1::uuid, unnest($2::uuid[]), $3::uuid
             ON CONFLICT DO NOTHING`,
            [tarefa.codigo, tarefa.requisitos, tarefa.projeto.codigo],
        );
        await conexao.consultar(
            `INSERT INTO tarefa_responsaveis (tarefa_codigo, usuario_codigo)
             SELECT $1::uuid, unnest($2::uuid[])`,
            [tarefa.codigo, tarefa.responsaveis.map((r) => r.codigo)],
        );

        for (let ordem = 0; ordem < tarefa.checklist.length; ordem++) {
            const item = tarefa.checklist[ordem];
            await conexao.consultar(
                `INSERT INTO tarefa_checklist_itens (codigo, tarefa_codigo, texto, feito, ordem, responsavel_codigo)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [item.codigo, tarefa.codigo, item.texto, item.feito, ordem, item.responsavel?.codigo ?? null],
            );
        }
    }

    /** `comLixeira`: monta também as da lixeira (só as leituras da lixeira pedem). */
    private async carregar(codigos: string[], comLixeira = false): Promise<Tarefa[]> {
        if (codigos.length === 0) {
            return [];
        }

        const linhas = new Map<string, any>(
            (
                await this.conexao.consultar(`${SELECT_TAREFA} WHERE codigo = ANY($1::uuid[]) AND (excluida_em IS NULL OR $2)`, [
                    [...new Set(codigos)],
                    comLixeira,
                ])
            ).map((l: any) => [l.codigo, l]),
        );

        const todos = [...linhas.keys()];

        // Predecessora na lixeira fica de fora da leitura (o vínculo segue no banco para quando ela voltar).
        const dependencias = await this.conexao.consultar(
            `SELECT td.tarefa_codigo, td.depende_de_codigo
             FROM tarefa_dependencias td
             JOIN tarefas d ON d.codigo = td.depende_de_codigo
             WHERE td.tarefa_codigo = ANY($1::uuid[]) AND d.excluida_em IS NULL
             ORDER BY td.tarefa_codigo, d.posicao, d.data_fim, d.codigo`,
            [todos],
        );

        const requisitos = await this.conexao.consultar(
            `SELECT tr.tarefa_codigo, tr.requisito_codigo
             FROM tarefa_requisitos tr
             JOIN requisitos_projeto r ON r.codigo = tr.requisito_codigo
             WHERE tr.tarefa_codigo = ANY($1::uuid[])
             ORDER BY tr.tarefa_codigo, array_position(ARRAY['RF','RNF','RN','AC'], r.tipo), r.numero`,
            [todos],
        );

        const vinculos = await this.conexao.consultar(
            `SELECT tarefa_codigo, usuario_codigo
             FROM tarefa_responsaveis
             WHERE tarefa_codigo = ANY($1::uuid[])`,
            [todos],
        );

        const itens = await this.conexao.consultar(
            `SELECT codigo, tarefa_codigo, texto, feito, responsavel_codigo
             FROM tarefa_checklist_itens
             WHERE tarefa_codigo = ANY($1::uuid[])
             ORDER BY tarefa_codigo, ordem`,
            [todos],
        );

        const projetos = await carregarProjetos(this.conexao, [...linhas.values()].map((l) => l.projeto_codigo).filter(Boolean));

        const usuarios = await carregarUsuarios(this.conexao, [
            ...vinculos.map((v) => v.usuario_codigo),
            ...itens.map((i) => i.responsavel_codigo).filter(Boolean),
            ...[...linhas.values()].map((l) => l.concluida_por_codigo).filter(Boolean),
            ...[...linhas.values()].map((l) => l.criada_por_codigo).filter(Boolean),
        ]);

        const construir = (codigo: string): Tarefa => {
            const linha = linhas.get(codigo);
            const dependeDe = dependencias.filter((d) => d.tarefa_codigo === codigo).map((d) => d.depende_de_codigo as string);
            const responsaveis = vinculos.filter((v) => v.tarefa_codigo === codigo).map((v) => usuarios.get(v.usuario_codigo)!);

            const checklist = itens
                .filter((i) => i.tarefa_codigo === codigo)
                .map(
                    (i) =>
                        new ItemChecklistTarefa(
                            i.texto,
                            i.feito,
                            i.codigo,
                            i.responsavel_codigo ? (usuarios.get(i.responsavel_codigo) ?? null) : null,
                        ),
                );

            const projeto = projetos.get(linha.projeto_codigo)!;
            // Coluna não achada (dado estranho): o construtor cai na coluna que corresponde ao status.
            const coluna = projeto.colunas.find((c) => c.codigo === linha.coluna_codigo) ?? null;

            return new Tarefa(
                projeto,
                linha.titulo,
                linha.data_inicio,
                linha.data_fim,
                linha.status as StatusTarefa,
                linha.descricao,
                linha.data_conclusao,
                dependeDe,
                responsaveis,
                checklist,
                linha.codigo,
                linha.concluida_por_codigo ? (usuarios.get(linha.concluida_por_codigo) ?? null) : null,
                linha.criada_por_codigo ? (usuarios.get(linha.criada_por_codigo) ?? null) : null,
                coluna,
                {
                    codigoFase: linha.fase_codigo,
                    prontoQuando: linha.pronto_quando,
                    // NUMERIC chega do pg como texto.
                    horasEstimadas: linha.horas_estimadas === null ? null : Number(linha.horas_estimadas),
                    requisitos: requisitos.filter((r) => r.tarefa_codigo === codigo).map((r) => r.requisito_codigo as string),
                },
            );
        };

        return codigos.filter((codigo) => linhas.has(codigo)).map(construir);
    }
}

/** Nova ordem da coluna com `codigo` antes de `antesDe` (ou no fim). `antesDe` fora da coluna: 409 QUADRO_MUDOU. */
export function reposicionar(ordem: readonly string[], codigo: string, antesDe: string | null): string[] {
    if (antesDe === codigo) return [...ordem];
    const sem = ordem.filter((c) => c !== codigo);
    if (antesDe === null) return [...sem, codigo];
    const i = sem.indexOf(antesDe);
    if (i === -1) throw new ErroConflito(MENSAGENS_DE_ERRO.COLUNA.QUADRO_MUDOU, "QUADRO_MUDOU");
    return [...sem.slice(0, i), codigo, ...sem.slice(i)];
}
