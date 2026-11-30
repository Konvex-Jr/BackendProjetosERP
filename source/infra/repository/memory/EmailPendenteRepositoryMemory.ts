import { randomUUID } from "crypto";
import EmailPendenteRepositoryInterface, { EmailPendente, NovoEmail } from "../../../domain/interfaces/EmailPendenteRepositoryInterface";

interface Registro extends EmailPendente {
    enviadoEm: Date | null;
    descartadoEm: Date | null;
    ultimoErro: string | null;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export default class EmailPendenteRepositoryMemory implements EmailPendenteRepositoryInterface {
    private registros: Registro[] = [];

    async enfileirar(itens: NovoEmail[]): Promise<void> {
        for (const i of itens) {
            const repetido =
                i.diaPrazo !== null &&
                this.registros.some(
                    (r) =>
                        r.tipo === i.tipo &&
                        r.codigoTarefa === i.codigoTarefa &&
                        r.codigoUsuario === i.codigoUsuario &&
                        dia(r.diaPrazo) === dia(i.diaPrazo),
                );
            if (repetido) continue;
            this.registros.push({
                ...i,
                diaPrazo: i.diaPrazo ? new Date(i.diaPrazo) : null,
                codigo: randomUUID(),
                criadoEm: new Date(),
                tentativas: 0,
                enviadoEm: null,
                descartadoEm: null,
                ultimoErro: null,
            });
        }
    }

    async pendentes(limite: number): Promise<EmailPendente[]> {
        return this.registros
            .map((r, i) => ({ r, i }))
            .filter(({ r }) => !r.enviadoEm && !r.descartadoEm)
            .sort((a, b) => a.r.criadoEm.getTime() - b.r.criadoEm.getTime() || a.i - b.i)
            .slice(0, limite)
            .map(({ r }) => ({
                codigo: r.codigo,
                codigoUsuario: r.codigoUsuario,
                tipo: r.tipo,
                codigoTarefa: r.codigoTarefa,
                codigoAutor: r.codigoAutor,
                diaPrazo: r.diaPrazo ? new Date(r.diaPrazo) : null,
                criadoEm: r.criadoEm,
                tentativas: r.tentativas,
            }));
    }

    async marcarEnviado(codigo: string, agora: Date): Promise<void> {
        const r = this.registros.find((x) => x.codigo === codigo);
        if (r) r.enviadoEm = agora;
    }

    async registrarFalha(codigo: string, erro: string): Promise<number> {
        const r = this.registros.find((x) => x.codigo === codigo);
        if (!r) return 0;
        r.tentativas += 1;
        r.ultimoErro = erro;
        return r.tentativas;
    }

    async descartar(codigo: string, agora: Date): Promise<void> {
        const r = this.registros.find((x) => x.codigo === codigo);
        if (r) r.descartadoEm = agora;
    }

    async apagarAntigos(limite: Date): Promise<number> {
        const antes = this.registros.length;
        this.registros = this.registros.filter(
            (r) => !((r.enviadoEm && r.enviadoEm < limite) || (r.descartadoEm && r.descartadoEm < limite)),
        );
        return antes - this.registros.length;
    }
}
