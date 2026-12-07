import Sugestao from "../../../domain/entity/Sugestao";
import SugestaoRepositoryInterface from "../../../domain/interfaces/SugestaoRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

export default class SugestaoRepositoryDatabase implements SugestaoRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async criar(s: Sugestao): Promise<void> {
        await this.conexao.consultar(
            "INSERT INTO sugestoes (codigo, usuario_codigo, autor_nome, tipo, texto, tela, criada_em) VALUES ($1, $2, $3, $4, $5, $6, $7)",
            [s.codigo, s.usuarioCodigo, s.autorNome, s.tipo, s.texto, s.tela, s.criadaEm],
        );
    }

    async listar(): Promise<Sugestao[]> {
        const linhas = await this.conexao.consultar(
            "SELECT codigo, usuario_codigo, autor_nome, tipo, texto, tela, criada_em FROM sugestoes ORDER BY criada_em DESC, codigo",
        );
        return linhas.map(
            (l: any) => new Sugestao(l.usuario_codigo, l.autor_nome, l.tipo, l.texto, l.tela, new Date(l.criada_em), l.codigo),
        );
    }

    async contarDesde(usuario: string, desde: Date): Promise<number> {
        const [linha] = await this.conexao.consultar(
            "SELECT count(*)::int AS n FROM sugestoes WHERE usuario_codigo = $1 AND criada_em >= $2",
            [usuario, desde],
        );
        return linha.n;
    }
}
