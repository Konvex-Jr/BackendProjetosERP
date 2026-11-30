import EmailPendenteRepositoryInterface, {
    EmailPendente,
    NovoEmail,
    TipoEmail,
} from "../../../domain/interfaces/EmailPendenteRepositoryInterface";
import ConexaoBanco from "../../database/ConexaoBanco";

/** Fila de e-mails de aviso no PostgreSQL. `dia_prazo` é DATE: grava o dia (UTC, como o PgConexao lê) sem deslocar fuso. */
export default class EmailPendenteRepositoryDatabase implements EmailPendenteRepositoryInterface {
    constructor(private readonly conexao: ConexaoBanco) {}

    async enfileirar(itens: NovoEmail[]): Promise<void> {
        for (const i of itens) {
            await this.conexao.consultar(
                `INSERT INTO emails_pendentes (usuario_codigo, tipo, tarefa_codigo, autor_codigo, dia_prazo)
                 VALUES ($1, $2, $3, $4, $5::date)
                 ON CONFLICT DO NOTHING`,
                [i.codigoUsuario, i.tipo, i.codigoTarefa, i.codigoAutor, i.diaPrazo ? i.diaPrazo.toISOString().slice(0, 10) : null],
            );
        }
    }

    async pendentes(limite: number): Promise<EmailPendente[]> {
        const linhas = await this.conexao.consultar(
            `SELECT codigo, usuario_codigo, tipo, tarefa_codigo, autor_codigo, dia_prazo, criado_em, tentativas
             FROM emails_pendentes WHERE enviado_em IS NULL AND descartado_em IS NULL
             ORDER BY criado_em, codigo LIMIT $1
             FOR UPDATE SKIP LOCKED`,
            [limite],
        );
        return linhas.map((l: any) => ({
            codigo: l.codigo,
            codigoUsuario: l.usuario_codigo,
            tipo: l.tipo as TipoEmail,
            codigoTarefa: l.tarefa_codigo,
            codigoAutor: l.autor_codigo,
            diaPrazo: l.dia_prazo,
            criadoEm: l.criado_em,
            tentativas: l.tentativas,
        }));
    }

    async marcarEnviado(codigo: string, agora: Date): Promise<void> {
        await this.conexao.consultar("UPDATE emails_pendentes SET enviado_em = $2 WHERE codigo = $1", [codigo, agora]);
    }

    async registrarFalha(codigo: string, erro: string): Promise<number> {
        const linhas = await this.conexao.consultar(
            "UPDATE emails_pendentes SET tentativas = tentativas + 1, ultimo_erro = $2 WHERE codigo = $1 RETURNING tentativas",
            [codigo, erro],
        );
        return linhas[0]?.tentativas ?? 0;
    }

    async descartar(codigo: string, agora: Date): Promise<void> {
        await this.conexao.consultar("UPDATE emails_pendentes SET descartado_em = $2 WHERE codigo = $1", [codigo, agora]);
    }

    async apagarAntigos(limite: Date): Promise<number> {
        const linhas = await this.conexao.consultar(
            `DELETE FROM emails_pendentes
             WHERE (enviado_em IS NOT NULL AND enviado_em < $1) OR (descartado_em IS NOT NULL AND descartado_em < $1)
             RETURNING codigo`,
            [limite],
        );
        return linhas.length;
    }
}
