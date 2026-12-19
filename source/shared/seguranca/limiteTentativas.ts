import { createHash } from "crypto";

/** Chave maior que isto é guardada pelo SHA-256: quem escolhe a chave (um e-mail digitado) não escolhe o tamanho do que fica na memória. */
const TAMANHO_MAXIMO_CHAVE = 128;

/**
 * Conta falhas por chave numa janela de tempo e diz quando bloquear (auditoria de 13/11/2026:
 * o login não tinha limite de tentativas). Fica em memória: a API roda num processo só, e
 * reiniciar o container zerar a contagem é aceitável.
 */
export class LimiteTentativas {
    private readonly falhas = new Map<string, number[]>();
    /** Última varredura das chaves vencidas (teste de invasão de 18/12/2026: sem ela, chave que ninguém repete ficava para sempre). */
    private ultimaLimpeza: number;

    constructor(
        private readonly maximo: number,
        private readonly janelaMs: number,
        private readonly agora: () => number = Date.now,
    ) {
        this.ultimaLimpeza = agora();
    }

    /** Quantas chaves estão guardadas (para teste e diagnóstico). */
    get tamanho(): number {
        return this.falhas.size;
    }

    private resumir(chave: string): string {
        return chave.length > TAMANHO_MAXIMO_CHAVE ? createHash("sha256").update(chave).digest("hex") : chave;
    }

    /** Falhas ainda dentro da janela; também descarta chaves velhas para o mapa não crescer. */
    private recentes(chave: string): number[] {
        const limite = this.agora() - this.janelaMs;
        const lista = (this.falhas.get(chave) ?? []).filter((t) => t > limite);
        if (lista.length) this.falhas.set(chave, lista);
        else this.falhas.delete(chave);
        return lista;
    }

    /** 0 se pode tentar; senão, quantos segundos faltam para liberar. */
    segundosBloqueado(chave: string): number {
        const lista = this.recentes(this.resumir(chave));
        if (lista.length < this.maximo) return 0;
        // Libera quando a falha mais antiga que ainda conta sai da janela.
        const liberaEm = lista[lista.length - this.maximo] + this.janelaMs;
        return Math.max(1, Math.ceil((liberaEm - this.agora()) / 1000));
    }

    registrarFalha(chave: string): void {
        const curta = this.resumir(chave);
        this.falhas.set(curta, [...this.recentes(curta), this.agora()]);
        // Uma varredura por janela (e sempre que o mapa passa de 10 mil): o que venceu sai mesmo sem ser consultado de novo.
        if (this.falhas.size > 10_000 || this.agora() - this.ultimaLimpeza >= this.janelaMs) this.limparVencidas();
    }

    /**
     * Tira a tentativa mais recente da chave. Quem confere algo demorado (senha) registra a tentativa ANTES de
     * conferir, para uma rajada simultânea não passar inteira pelo limite, e desfaz aqui quando ela não era falha.
     */
    desfazerFalha(chave: string): void {
        const curta = this.resumir(chave);
        const lista = this.recentes(curta);
        if (!lista.length) return;
        lista.pop();
        if (lista.length) this.falhas.set(curta, lista);
        else this.falhas.delete(curta);
    }

    limpar(chave: string): void {
        this.falhas.delete(this.resumir(chave));
    }

    private limparVencidas(): void {
        this.ultimaLimpeza = this.agora();
        for (const chave of [...this.falhas.keys()]) this.recentes(chave);
    }
}
