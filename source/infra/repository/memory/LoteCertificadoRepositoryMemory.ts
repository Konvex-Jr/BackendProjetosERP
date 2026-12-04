import { randomUUID } from "crypto";
import LoteCertificadoRepositoryInterface, {
    CertificadoCongelado,
    LoteCertificado,
    SituacaoLote,
} from "../../../domain/interfaces/LoteCertificadoRepositoryInterface";

const copia = <T>(x: T): T => structuredClone(x);

export default class LoteCertificadoRepositoryMemory implements LoteCertificadoRepositoryInterface {
    private lotes: LoteCertificado[] = [];
    private certificados: CertificadoCongelado[] = [];

    async cancelarSeAguardaPresidente(codigo: string): Promise<boolean> {
        const l = this.lotes.find((x) => x.codigo === codigo && x.situacao === "aguardando_presidente");
        if (!l) return false;
        l.situacao = "cancelado";
        return true;
    }

    async criar(codigoProjeto: string, projetoNome: string): Promise<LoteCertificado | null> {
        // Mesmo efeito do índice único parcial do banco (ON CONFLICT DO NOTHING).
        if (this.lotes.some((l) => l.codigoProjeto === codigoProjeto && l.situacao !== "cancelado")) return null;
        const lote: LoteCertificado = {
            codigo: randomUUID(),
            codigoProjeto,
            projetoNome,
            situacao: "aguardando_presidente",
            criadoEm: new Date(),
            codigoPresidente: null,
            presidente: null,
            orientadorNome: null,
            orientadorEmail: null,
            orientadorEm: null,
            orientadorIp: null,
            tokenHash: null,
            tokenExpira: null,
            codigoHash: null,
            codigoExpira: null,
            codigoPedidoEm: null,
            codigoErros: 0,
            codigoPedidos: 0,
        };
        this.lotes.push(lote);
        return copia(lote);
    }

    async buscar(codigo: string) {
        const l = this.lotes.find((x) => x.codigo === codigo);
        return l ? copia(l) : null;
    }

    async buscarAtivoDoProjeto(codigoProjeto: string) {
        const l = this.lotes.find((x) => x.codigoProjeto === codigoProjeto && x.situacao !== "cancelado");
        return l ? copia(l) : null;
    }

    async listarPorSituacao(situacao: SituacaoLote) {
        return this.lotes.filter((l) => l.situacao === situacao).map(copia);
    }

    async travar(codigo: string) {
        return this.buscar(codigo);
    }

    async salvar(lote: LoteCertificado) {
        const i = this.lotes.findIndex((l) => l.codigo === lote.codigo);
        if (i >= 0) this.lotes[i] = copia(lote);
    }

    async buscarPorTokenHash(tokenHash: string) {
        const l = this.lotes.find((x) => x.tokenHash === tokenHash);
        return l ? copia(l) : null;
    }

    async inserirCertificados(certificados: CertificadoCongelado[]) {
        this.certificados.push(...certificados.map(copia));
    }

    async listarCertificadosDoLote(codigoLote: string) {
        return this.certificados.filter((c) => c.codigoLote === codigoLote).map(copia);
    }

    async listarCertificadosDoUsuario(codigoUsuario: string) {
        return this.certificados.filter((c) => c.codigoUsuario === codigoUsuario).map(copia);
    }

    async buscarCertificado(codigo: string) {
        const c = this.certificados.find((x) => x.codigo === codigo);
        return c ? copia(c) : null;
    }

    async buscarPorValidacao(validacao: string) {
        const c = this.certificados.find((x) => x.validacao === validacao);
        return c ? copia(c) : null;
    }
}
