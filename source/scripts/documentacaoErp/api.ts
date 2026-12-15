/** Chamadas HTTP da carga da documentação (mesmo esquema do scripts/dados-ficticios.mjs). */
export type Api = {
    chamar: (metodo: string, caminho: string, corpo?: unknown) => Promise<{ status: number; dados: any }>;
    exigir: (metodo: string, caminho: string, corpo?: unknown) => Promise<any>;
    baixar: (caminho: string) => Promise<Buffer>;
    enviarArquivo: (caminho: string, nome: string, conteudo: Buffer) => Promise<any>;
};

export function criarApi(base: string, obterToken: () => string | null): Api {
    const chamar = async (metodo: string, caminho: string, corpo?: unknown) => {
        const headers: Record<string, string> = {};
        const token = obterToken();
        if (token) headers["access-token"] = token;
        if (corpo !== undefined) headers["Content-Type"] = "application/json";
        const r = await fetch(base + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
        const texto = await r.text();
        let dados: any = null;
        try {
            dados = texto ? JSON.parse(texto) : null;
        } catch {
            dados = texto;
        }
        return { status: r.status, dados };
    };
    const exigir = async (metodo: string, caminho: string, corpo?: unknown) => {
        const r = await chamar(metodo, caminho, corpo);
        if (r.status < 200 || r.status > 299) {
            const msg = typeof r.dados === "object" && r.dados ? (r.dados.message ?? r.dados.erro ?? JSON.stringify(r.dados)) : r.dados;
            throw new Error(`${metodo} ${caminho} respondeu ${r.status}: ${msg}`);
        }
        return r.dados;
    };
    const comArquivo = async (metodo: string, caminho: string, extra: RequestInit = {}) => {
        const r = await fetch(base + caminho, {
            ...extra,
            method: metodo,
            headers: { ...(extra.headers as Record<string, string>), "access-token": obterToken() ?? "" },
        });
        if (!r.ok) throw new Error(`${metodo} ${caminho} respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`);
        return r;
    };
    const baixar = async (caminho: string) => Buffer.from(await (await comArquivo("GET", caminho)).arrayBuffer());
    const enviarArquivo = async (caminho: string, nome: string, conteudo: Buffer) => {
        const r = await comArquivo("POST", caminho, {
            headers: { "Content-Type": "application/octet-stream", "X-Nome-Arquivo": encodeURIComponent(nome) },
            body: new Uint8Array(conteudo),
        });
        return r.json();
    };
    return { chamar, exigir, baixar, enviarArquivo };
}
