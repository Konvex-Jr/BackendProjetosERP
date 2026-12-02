import GoogleContaRepositoryInterface, { GoogleConta } from "../../../domain/interfaces/GoogleContaRepositoryInterface";

const VALIDADE_ESTADO_MS = 10 * 60 * 1000;

export default class GoogleContaRepositoryMemory implements GoogleContaRepositoryInterface {
    private contas = new Map<string, GoogleConta>();
    private estados = new Map<string, { usuarioCodigo: string; criadoEm: number }>();

    async buscar(usuarioCodigo: string): Promise<GoogleConta | null> {
        const c = this.contas.get(usuarioCodigo);
        return c ? { ...c, conectadoEm: new Date(c.conectadoEm) } : null;
    }

    async salvar(conta: Omit<GoogleConta, "conectadoEm" | "precisaReconectar">): Promise<void> {
        this.contas.set(conta.usuarioCodigo, { ...conta, conectadoEm: new Date(), precisaReconectar: false });
    }

    async marcarReconectar(usuarioCodigo: string): Promise<void> {
        const c = this.contas.get(usuarioCodigo);
        if (c) c.precisaReconectar = true;
    }

    async apagar(usuarioCodigo: string): Promise<GoogleConta | null> {
        const c = await this.buscar(usuarioCodigo);
        this.contas.delete(usuarioCodigo);
        return c;
    }

    async criarEstado(estado: string, usuarioCodigo: string): Promise<void> {
        const agora = Date.now();
        for (const [chave, e] of this.estados) if (agora - e.criadoEm > VALIDADE_ESTADO_MS) this.estados.delete(chave);
        this.estados.set(estado, { usuarioCodigo, criadoEm: agora });
    }

    async consumirEstado(estado: string): Promise<string | null> {
        const e = this.estados.get(estado);
        this.estados.delete(estado);
        if (!e || Date.now() - e.criadoEm > VALIDADE_ESTADO_MS) return null;
        return e.usuarioCodigo;
    }
}
