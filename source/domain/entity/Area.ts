import { v4 as uuid } from "uuid";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";

/** Área da Konvex, em hierarquia (ADR-007). */
export default class Area {
    readonly codigo: string;
    readonly nome: string;
    readonly codigoAreaPai: string | null;
    readonly ativa: boolean;
    /** A área tem projeto geral (sessão 24b). Desligado, o geral é excluído e não volta. */
    readonly temGeral: boolean;
    /** Sessão 32a: área de que todos fazem parte (Projetos). Marcada pela migração 032; sem tela para trocar. */
    readonly obrigatoria: boolean;

    constructor(nome: string, codigoAreaPai: string | null = null, ativa = true, codigo?: string, temGeral = true, obrigatoria = false) {
        this.codigo = codigo ?? uuid();
        this.nome = (nome ?? "").trim();
        this.codigoAreaPai = codigoAreaPai || null;
        this.ativa = ativa;
        this.temGeral = temGeral;
        this.obrigatoria = obrigatoria;
        if (!this.nome) throw new ErroValidacao("O nome da área é obrigatório.", "NOME_AREA_OBRIGATORIO");
        if (this.nome.length > 80) throw new ErroValidacao("O nome da área deve ter até 80 caracteres.", "NOME_AREA_LONGO");
        if (this.codigoAreaPai === this.codigo) {
            throw new ErroValidacao("Uma área não pode ser superior a si mesma.", "AREA_CICLICA");
        }
    }
}

/** Códigos da área obrigatória e de todas as subáreas dela (vazio se nenhuma área é obrigatória). */
export function arvoreObrigatoria(areas: readonly Area[]): Set<string> {
    const arvore = new Set(areas.filter((a) => a.obrigatoria).map((a) => a.codigo));
    let cresceu = arvore.size > 0;
    while (cresceu) {
        cresceu = false;
        for (const a of areas) {
            if (a.codigoAreaPai && arvore.has(a.codigoAreaPai) && !arvore.has(a.codigo)) {
                arvore.add(a.codigo);
                cresceu = true;
            }
        }
    }
    return arvore;
}
