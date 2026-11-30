import { validate as uuidValido } from "uuid";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import PausaKonvex from "../../domain/entity/PausaKonvex";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { lerDataObrigatoria } from "../../shared/entradas";
import { exigirPermissao, Permissao, UsuarioAutenticado } from "../../shared/seguranca/permissoes";

export const SEM_PERMISSAO_PAUSAS = "Você não tem permissão para configurar feriados e pausas.";

/** Feriados e pausas da Konvex (sessão 33a): todos leem; grava a lista inteira quem configura a estrutura. */
export default class SalvarPausas {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async listar(): Promise<PausaKonvex[]> {
        return this.factory.criarPausaRepository().listar();
    }

    async execute(input: { pausas: unknown; quem: UsuarioAutenticado | undefined | null }): Promise<PausaKonvex[]> {
        exigirPermissao(input.quem, Permissao.CONFIG_ESTRUTURA, SEM_PERMISSAO_PAUSAS);
        if (!Array.isArray(input.pausas)) throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.LISTA_INVALIDA, "PAUSA_INVALIDA");
        const pausas = input.pausas.map((p: any) => {
            if (p === null || typeof p !== "object") throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.LISTA_INVALIDA, "PAUSA_INVALIDA");
            const informado = p.codigo !== undefined && p.codigo !== null && p.codigo !== "";
            if (informado && (typeof p.codigo !== "string" || !uuidValido(p.codigo))) {
                throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.CODIGO_INVALIDO, "PAUSA_INVALIDA");
            }
            const codigo = informado ? p.codigo.toLowerCase() : undefined;
            return new PausaKonvex(p.nome, p.tipo, lerDataObrigatoria(p.inicio, "inicio"), lerDataObrigatoria(p.fim, "fim"), codigo);
        });
        if (new Set(pausas.map((p) => p.codigo)).size !== pausas.length) {
            throw new ErroValidacao(MENSAGENS_DE_ERRO.PAUSA.CODIGO_REPETIDO, "PAUSA_INVALIDA");
        }
        const repo = this.factory.criarPausaRepository();
        await repo.substituir(pausas);
        return repo.listar();
    }
}
