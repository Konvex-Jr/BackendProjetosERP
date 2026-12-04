import { compare } from "bcrypt";
import { createHash, randomBytes, randomInt, randomUUID } from "crypto";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { CertificadoCongelado, LoteCertificado, SituacaoLote } from "../../domain/interfaces/LoteCertificadoRepositoryInterface";
import { EmailSaida } from "../../domain/interfaces/EnvioEmailInterface";
import Projeto from "../../domain/entity/Projeto";
import StatusProjeto, { STATUS_PROJETO_ATIVO } from "../../domain/enum/StatusProjeto";
import { DadosCertificado, montarCertificado } from "../../domain/service/certificado";
import { hoje } from "../../shared/datas";
import { ErroAplicacao } from "../../shared/erros/ErroAplicacao";
import { ErroConflito } from "../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirAutenticado, UsuarioAutenticado } from "../../shared/seguranca/permissoes";
import { ehPresidente } from "../../shared/seguranca/hierarquia";
import { emailCodigo, emailDisponivel, emailParaOrientador, emailParaPresidente } from "./textosCertificado";

const MSG = MENSAGENS_DE_ERRO.CERTIFICADO;
const MINUTO = 60_000;
const VALIDADE_LINK = 30 * 24 * 60 * MINUTO;
const VALIDADE_CODIGO = 10 * MINUTO;
const ESPERA_CODIGO = MINUTO;
const MAX_ERROS = 5;
const MAX_PEDIDOS = 10;
/** Sem letras e números que se confundem (0/O, 1/I/L). */
const ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

const sha256 = (texto: string) => createHash("sha256").update(texto).digest("hex");

/** Código de validação curto e legível: XXXX-XXXX-XXXX. */
export function novoCodigoValidacao(): string {
    const bytes = randomBytes(12);
    const letras = [...bytes].map((b) => ALFABETO[b % ALFABETO.length]).join("");
    return `${letras.slice(0, 4)}-${letras.slice(4, 8)}-${letras.slice(8, 12)}`;
}

/** Hash do conteúdo congelado (a validação mostra; muda se qualquer dado mudar). */
export function hashDoCertificado(c: Omit<CertificadoCongelado, "codigo" | "hash" | "validacao" | "codigoUsuario">): string {
    const { codigoLote, pessoa, projeto, classe, inicio, fim, horas, tarefasConcluidas, tarefasSemHoras, destaques } = c;
    return sha256(
        JSON.stringify({ codigoLote, pessoa, projeto, classe, inicio, fim, horas, tarefasConcluidas, tarefasSemHoras, destaques }),
    );
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export interface ItemDoLote {
    codigoUsuario: string | null;
    pessoa: string;
    inicio: string;
    fim: string;
    horas: number;
    tarefasConcluidas: number;
    tarefasSemHoras: number;
    destaques: string[];
    /** Só depois da assinatura do presidente. */
    codigoCertificado: string | null;
}

export interface Assinaturas {
    presidente: { nome: string; em: string } | null;
    orientador: { nome: string; em: string } | null;
}

/**
 * Certificado por projeto com assinatura eletrônica (sessão 36). Ao concluir o projeto nasce um lote; o presidente
 * assina com a senha (os certificados ficam congelados), o professor orientador assina pelo link com código enviado ao
 * e-mail dele, e só então a pessoa baixa. E-mails saem fora da transação: falha de envio vai ao log e não desfaz nada.
 */
export default class GerirCertificados {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly agora: () => Date = () => new Date(),
    ) {}

    // ---------- abertura e cancelamento (chamado ao mudar o status do projeto) ----------

    /** Concluir cria o lote (e avisa o presidente); sair de Concluído antes da assinatura do presidente cancela. */
    async aoMudarStatus(antes: StatusProjeto | null, depois: Projeto): Promise<void> {
        if (depois.geralDaArea || antes === depois.status) return;
        const lotes = this.factory.criarLoteCertificadoRepository();
        const ativo = await lotes.buscarAtivoDoProjeto(depois.codigo);
        if (depois.status !== StatusProjeto.CONCLUIDO) {
            // Arquivar o projeto concluído não mexe no lote; só voltar a ativo (reabrir) descarta.
            if (ativo && STATUS_PROJETO_ATIVO.includes(depois.status)) await lotes.cancelarSeAguardaPresidente(ativo.codigo);
            return;
        }
        if (ativo || !depois.participacoes.length) return;
        const lote = await lotes.criar(depois.codigo, depois.nome);
        if (!lote) return; // outro pedido concluiu ao mesmo tempo e já criou
        const presidente = await this.factory.criarPeriodoAreaRepository().buscarPresidente();
        if (!presidente) return;
        await this.factory.criarAvisoRepository().criarVarios([
            {
                codigoUsuario: presidente,
                tipo: "certificados_para_assinar",
                codigoTarefa: null,
                codigoCapacitacao: null,
                codigoAutor: null,
                codigoLote: lote.codigo,
            },
        ]);
        const usuario = await this.factory.criarUsuarioRepository().buscarPorCodigo(presidente);
        if (usuario) await this.enviar({ para: usuario.email, ...emailParaPresidente(depois.nome, lote.codigo) });
    }

    // ---------- presidente ----------

    /** Lotes que esperam o presidente ou o professor (o presidente reenvia o link) e os assinados (PDF de quem saiu). */
    async listarParaAssinar(quem: UsuarioAutenticado | undefined | null) {
        this.exigirPresidente(quem);
        const lotes = this.factory.criarLoteCertificadoRepository();
        const todos = [
            ...(await lotes.listarPorSituacao("aguardando_presidente")),
            ...(await lotes.listarPorSituacao("aguardando_orientador")),
            ...(await lotes.listarPorSituacao("assinado")),
        ];
        return todos.map((l) => ({ codigo: l.codigo, projeto: l.projetoNome, situacao: l.situacao, criadoEm: iso(l.criadoEm) }));
    }

    async obterLote(codigo: string, quem: UsuarioAutenticado | undefined | null) {
        this.exigirPresidente(quem);
        const lote = await this.factory.criarLoteCertificadoRepository().buscar(codigo);
        if (!lote) throw new ErroNaoEncontrado(MSG.LOTE_NAO_ENCONTRADO);
        const config = await this.factory.criarConfigCertificadoRepository().obter();
        return {
            codigo: lote.codigo,
            codigoProjeto: lote.codigoProjeto,
            projeto: lote.projetoNome,
            situacao: lote.situacao,
            assinaturas: assinaturas(lote),
            orientador: lote.orientadorNome
                ? { nome: lote.orientadorNome, email: lote.orientadorEmail }
                : config.orientadorNome
                  ? { nome: config.orientadorNome, email: config.orientadorEmail }
                  : null,
            linkVenceEm: lote.situacao === "aguardando_orientador" ? iso(lote.tokenExpira) : null,
            itens: await this.itensDoLote(lote),
        };
    }

    async assinarComoPresidente(codigo: string, senha: unknown, quem: UsuarioAutenticado | undefined | null, ip: string | null) {
        const eu = this.exigirPresidente(quem);
        const usuario = await this.factory.criarUsuarioRepository().buscarPorCodigo(eu.codigo);
        const confere = typeof senha === "string" && !!usuario?.senha && (await compare(senha, usuario.senha));
        if (!confere) throw new ErroValidacao(MSG.SENHA_INCORRETA, "SENHA_INCORRETA");
        const config = await this.factory.criarConfigCertificadoRepository().obter();
        if (!config.orientadorNome || !config.orientadorEmail) throw new ErroValidacao(MSG.SEM_ORIENTADOR, "CERTIFICADO_SEM_ORIENTADOR");

        const token = randomBytes(32).toString("base64url");
        const agora = this.agora();
        const lote = await this.factory.emTransacao(async (f) => {
            const lotes = f.criarLoteCertificadoRepository();
            const atual = await lotes.travar(codigo);
            if (!atual) throw new ErroNaoEncontrado(MSG.LOTE_NAO_ENCONTRADO);
            exigirSituacao(atual, "aguardando_presidente");
            const dados = await this.calcular(f, atual);
            if (!dados.length) throw new ErroValidacao(MSG.LOTE_VAZIO, "LOTE_VAZIO");
            await lotes.inserirCertificados(
                dados.map((d) => {
                    const base = {
                        codigoLote: atual.codigo,
                        pessoa: d.pessoa,
                        projeto: d.projeto,
                        classe: d.classe,
                        inicio: d.inicio,
                        fim: d.fim,
                        horas: d.horas,
                        tarefasConcluidas: d.tarefasConcluidas,
                        tarefasSemHoras: d.tarefasSemHoras,
                        destaques: d.destaques,
                    };
                    return {
                        ...base,
                        codigo: randomUUID(),
                        codigoUsuario: d.codigoUsuario,
                        validacao: novoCodigoValidacao(),
                        hash: hashDoCertificado(base),
                    };
                }),
            );
            const assinado: LoteCertificado = {
                ...atual,
                situacao: "aguardando_orientador",
                codigoPresidente: eu.codigo,
                presidente: { nome: usuario!.nome, em: agora, ip },
                orientadorNome: config.orientadorNome,
                orientadorEmail: config.orientadorEmail,
                tokenHash: sha256(token),
                tokenExpira: new Date(agora.getTime() + VALIDADE_LINK),
                codigoHash: null,
                codigoExpira: null,
                codigoPedidoEm: null,
                codigoErros: 0,
                codigoPedidos: 0,
            };
            await lotes.salvar(assinado);
            return assinado;
        });
        await this.enviar({
            para: config.orientadorEmail,
            ...emailParaOrientador(config.orientadorNome, lote.projetoNome, lote.presidente!.nome, token),
        });
        return this.obterLote(codigo, quem);
    }

    /**
     * Link novo ao professor (o anterior deixa de valer), para o professor da configuração atual: corrigir o e-mail
     * em Configurações e reenviar conserta um link mandado ao endereço errado. Falha do e-mail aparece para o presidente.
     */
    async reenviar(codigo: string, quem: UsuarioAutenticado | undefined | null) {
        this.exigirPresidente(quem);
        const config = await this.factory.criarConfigCertificadoRepository().obter();
        if (!config.orientadorNome || !config.orientadorEmail) throw new ErroValidacao(MSG.SEM_ORIENTADOR, "CERTIFICADO_SEM_ORIENTADOR");
        const token = randomBytes(32).toString("base64url");
        const lote = await this.factory.emTransacao(async (f) => {
            const lotes = f.criarLoteCertificadoRepository();
            const atual = await lotes.travar(codigo);
            if (!atual) throw new ErroNaoEncontrado(MSG.LOTE_NAO_ENCONTRADO);
            exigirSituacao(atual, "aguardando_orientador");
            const novo = {
                ...atual,
                orientadorNome: config.orientadorNome,
                orientadorEmail: config.orientadorEmail,
                tokenHash: sha256(token),
                tokenExpira: new Date(this.agora().getTime() + VALIDADE_LINK),
                codigoHash: null,
                codigoExpira: null,
                codigoPedidoEm: null,
                codigoErros: 0,
                codigoPedidos: 0,
            };
            await lotes.salvar(novo);
            return novo;
        });
        await this.enviarOuFalhar({
            para: lote.orientadorEmail!,
            ...emailParaOrientador(lote.orientadorNome!, lote.projetoNome, lote.presidente!.nome, token),
        });
        return this.obterLote(codigo, quem);
    }

    /** Descarta um lote que ainda espera o presidente (por exemplo, projeto antigo que não precisa de certificado). */
    async cancelar(codigo: string, quem: UsuarioAutenticado | undefined | null) {
        this.exigirPresidente(quem);
        await this.factory.emTransacao(async (f) => {
            const lotes = f.criarLoteCertificadoRepository();
            const atual = await lotes.travar(codigo);
            if (!atual) throw new ErroNaoEncontrado(MSG.LOTE_NAO_ENCONTRADO);
            exigirSituacao(atual, "aguardando_presidente");
            await lotes.salvar({ ...atual, situacao: "cancelado" });
        });
        return { ok: true };
    }

    // ---------- professor orientador (rotas públicas, pelo token) ----------

    async verLink(token: unknown) {
        const lote = await this.loteDoToken(token);
        const certificados = await this.factory.criarLoteCertificadoRepository().listarCertificadosDoLote(lote.codigo);
        return {
            projeto: lote.projetoNome,
            orientador: lote.orientadorNome,
            emailMascarado: mascararEmail(lote.orientadorEmail ?? ""),
            presidente: { nome: lote.presidente!.nome, em: iso(lote.presidente!.em) },
            codigoEnviadoEm: iso(lote.codigoPedidoEm),
            certificados: certificados.map((c) => ({
                pessoa: c.pessoa,
                inicio: c.inicio,
                fim: c.fim,
                horas: c.horas,
                tarefasConcluidas: c.tarefasConcluidas,
                destaques: c.destaques,
                classe: c.classe,
            })),
        };
    }

    async pedirCodigo(token: unknown) {
        const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
        const agora = this.agora();
        const lote = await this.factory.emTransacao(async (f) => {
            const lotes = f.criarLoteCertificadoRepository();
            const achado = await this.loteDoToken(token, f);
            const atual = (await lotes.travar(achado.codigo))!;
            exigirSituacao(atual, "aguardando_orientador", "link");
            if (atual.codigoPedidoEm && agora.getTime() - atual.codigoPedidoEm.getTime() < ESPERA_CODIGO)
                throw new ErroValidacao(MSG.CODIGO_RECENTE, "CODIGO_RECENTE");
            if (atual.codigoPedidos >= MAX_PEDIDOS) throw new ErroValidacao(MSG.CODIGO_LIMITE, "CODIGO_LIMITE");
            const novo = {
                ...atual,
                codigoHash: sha256(`${atual.codigo}:${codigo}`),
                codigoExpira: new Date(agora.getTime() + VALIDADE_CODIGO),
                codigoPedidoEm: agora,
                codigoErros: 0,
                codigoPedidos: atual.codigoPedidos + 1,
            };
            await lotes.salvar(novo);
            return novo;
        });
        await this.enviarOuFalhar({ para: lote.orientadorEmail!, ...emailCodigo(codigo, lote.projetoNome) });
        return { enviadoPara: mascararEmail(lote.orientadorEmail ?? ""), validoAte: iso(lote.codigoExpira) };
    }

    async assinarComoOrientador(token: unknown, codigo: unknown, ip: string | null) {
        const agora = this.agora();
        // O erro de código precisa ficar gravado: a contagem sai da transação e o erro é lançado depois do COMMIT.
        const resultado = await this.factory.emTransacao(async (f) => {
            const lotes = f.criarLoteCertificadoRepository();
            const achado = await this.loteDoToken(token, f);
            const atual = (await lotes.travar(achado.codigo))!;
            exigirSituacao(atual, "aguardando_orientador", "link");
            if (
                !atual.codigoHash ||
                !atual.codigoExpira ||
                atual.codigoExpira.getTime() < agora.getTime() ||
                atual.codigoErros >= MAX_ERROS
            )
                return { erro: "expirado" as const };
            const digitado = String(codigo ?? "").replace(/\D/g, "");
            if (sha256(`${atual.codigo}:${digitado}`) !== atual.codigoHash) {
                const erros = atual.codigoErros + 1;
                await lotes.salvar({
                    ...atual,
                    codigoErros: erros,
                    ...(erros >= MAX_ERROS ? { codigoHash: null, codigoExpira: null } : {}),
                });
                return { erro: "invalido" as const, restantes: MAX_ERROS - erros };
            }
            const assinado: LoteCertificado = {
                ...atual,
                situacao: "assinado",
                orientadorEm: agora,
                orientadorIp: ip,
                tokenHash: null,
                tokenExpira: null,
                codigoHash: null,
                codigoExpira: null,
            };
            await lotes.salvar(assinado);
            const certificados = await lotes.listarCertificadosDoLote(atual.codigo);
            const pessoas = certificados.filter((c) => c.codigoUsuario).map((c) => c.codigoUsuario!);
            await f.criarAvisoRepository().criarVarios(
                pessoas.map((p) => ({
                    codigoUsuario: p,
                    tipo: "certificado_disponivel" as const,
                    codigoTarefa: null,
                    codigoCapacitacao: null,
                    codigoAutor: null,
                    codigoLote: atual.codigo,
                })),
            );
            return { lote: assinado, pessoas };
        });
        if ("erro" in resultado) {
            if (resultado.erro === "expirado" || !resultado.restantes) throw new ErroValidacao(MSG.CODIGO_EXPIRADO, "CODIGO_EXPIRADO");
            throw new ErroValidacao(`${MSG.CODIGO_INVALIDO} Restam ${resultado.restantes} tentativa(s).`, "CODIGO_INVALIDO");
        }
        const usuarios = this.factory.criarUsuarioRepository();
        for (const codigoPessoa of resultado.pessoas) {
            const u = await usuarios.buscarPorCodigo(codigoPessoa);
            if (u?.ativo) await this.enviar({ para: u.email, ...emailDisponivel(u.nome, resultado.lote.projetoNome) });
        }
        return { assinado: true, projeto: resultado.lote.projetoNome, quantidade: resultado.pessoas.length };
    }

    // ---------- pessoa e validação ----------

    /**
     * Certificados da pessoa com a situação; PDF só quando assinado. Antes do presidente, calculados ao vivo pelos
     * projetos dela; depois, pelos certificados congelados (seguem aparecendo mesmo com o projeto excluído).
     */
    async listarMeus(quem: UsuarioAutenticado | undefined | null) {
        const eu = exigirAutenticado(quem);
        const lotes = this.factory.criarLoteCertificadoRepository();
        const itens = [];
        const projetos = (await this.factory.criarProjetoRepository().listarPorMembro(eu.codigo)).filter((p) => !p.geralDaArea);
        for (const projeto of projetos) {
            const lote = await lotes.buscarAtivoDoProjeto(projeto.codigo);
            if (lote?.situacao !== "aguardando_presidente") continue;
            const item = (await this.itensDoLote(lote)).find((i) => i.codigoUsuario === eu.codigo);
            if (item) itens.push(meuItem(lote, item));
        }
        for (const c of await lotes.listarCertificadosDoUsuario(eu.codigo)) {
            const lote = await lotes.buscar(c.codigoLote);
            if (lote && (lote.situacao === "aguardando_orientador" || lote.situacao === "assinado")) itens.push(meuItem(lote, itemDe(c)));
        }
        return itens.sort((a, b) => b.fim.localeCompare(a.fim) || a.projeto.localeCompare(b.projeto, "pt-BR"));
    }

    /** Certificado assinado: da própria pessoa ou, para o presidente, de qualquer um. */
    async obterCertificado(codigo: string, quem: UsuarioAutenticado | undefined | null) {
        const eu = exigirAutenticado(quem);
        const c = await this.factory.criarLoteCertificadoRepository().buscarCertificado(codigo);
        if (!c || (c.codigoUsuario !== eu.codigo && !ehPresidente(eu))) throw new ErroNaoEncontrado(MSG.NAO_ENCONTRADO);
        const lote = await this.factory.criarLoteCertificadoRepository().buscar(c.codigoLote);
        if (lote?.situacao !== "assinado") throw new ErroNaoEncontrado(MSG.NAO_ENCONTRADO);
        return publico(c, lote);
    }

    /** Página pública de validação: só certificados de lote assinado. */
    async validar(validacao: unknown) {
        const texto = String(validacao ?? "")
            .trim()
            .toUpperCase();
        const repo = this.factory.criarLoteCertificadoRepository();
        const c = /^[A-Z0-9-]{1,20}$/.test(texto) ? await repo.buscarPorValidacao(texto) : null;
        const lote = c ? await repo.buscar(c.codigoLote) : null;
        if (!c || lote?.situacao !== "assinado") throw new ErroNaoEncontrado(MSG.NAO_ENCONTRADO);
        return publico(c, lote);
    }

    // ---------- apoio ----------

    private exigirPresidente(quem: UsuarioAutenticado | undefined | null): UsuarioAutenticado {
        const eu = exigirAutenticado(quem);
        if (!ehPresidente(eu)) throw new ErroProibido(MSG.SO_PRESIDENTE, "SO_PRESIDENTE");
        return eu;
    }

    private async loteDoToken(token: unknown, f: RepositoryFactoryInterface = this.factory): Promise<LoteCertificado> {
        const valido = typeof token === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(token);
        const lote = valido ? await f.criarLoteCertificadoRepository().buscarPorTokenHash(sha256(token)) : null;
        if (!lote || lote.situacao !== "aguardando_orientador" || !lote.tokenExpira || lote.tokenExpira.getTime() < this.agora().getTime())
            throw new ErroAplicacao(MSG.LINK_INVALIDO, "LINK_INVALIDO", 404);
        return lote;
    }

    /** Certificados ao vivo (antes do presidente) ou congelados. */
    private async itensDoLote(lote: LoteCertificado): Promise<ItemDoLote[]> {
        if (lote.situacao !== "aguardando_presidente" && lote.situacao !== "cancelado")
            return (await this.factory.criarLoteCertificadoRepository().listarCertificadosDoLote(lote.codigo)).map(itemDe);
        return (await this.calcular(this.factory, lote)).map((d) => ({
            codigoUsuario: d.codigoUsuario,
            pessoa: d.pessoa,
            inicio: d.inicio,
            fim: d.fim,
            horas: d.horas,
            tarefasConcluidas: d.tarefasConcluidas,
            tarefasSemHoras: d.tarefasSemHoras,
            destaques: d.destaques,
            codigoCertificado: null,
        }));
    }

    private async calcular(
        f: RepositoryFactoryInterface,
        lote: LoteCertificado,
    ): Promise<(DadosCertificado & { codigoUsuario: string })[]> {
        if (!lote.codigoProjeto) return [];
        const projeto = await f.criarProjetoRepository().buscarPorCodigo(lote.codigoProjeto);
        if (!projeto) return [];
        const tarefas = await f.criarTarefaRepository().listarPorProjeto(projeto.codigo);
        const pessoas = [...new Set(projeto.participacoes.map((p) => p.usuario.codigo))];
        return pessoas
            .map((codigo) => ({ codigo, d: montarCertificado(projeto, tarefas, codigo, hoje()) }))
            .filter((x) => x.d)
            .map((x) => ({ ...x.d!, codigoUsuario: x.codigo }))
            .sort((a, b) => a.pessoa.localeCompare(b.pessoa, "pt-BR"));
    }

    private async enviar(email: EmailSaida) {
        try {
            await this.factory.criarEnvioEmail().enviar(email);
        } catch (erro) {
            console.error(`Certificado: e-mail não enviado (${email.assunto}):`, erro instanceof Error ? erro.message : erro);
        }
    }

    private async enviarOuFalhar(email: EmailSaida) {
        try {
            await this.factory.criarEnvioEmail().enviar(email);
        } catch (erro) {
            console.error(`Certificado: e-mail não enviado (${email.assunto}):`, erro instanceof Error ? erro.message : erro);
            throw new ErroAplicacao(MSG.EMAIL_FALHOU, "EMAIL_FALHOU", 503);
        }
    }
}

function exigirSituacao(lote: LoteCertificado, situacao: SituacaoLote, comoLink?: "link") {
    if (lote.situacao === situacao) return;
    if (comoLink) throw new ErroAplicacao(MSG.LINK_INVALIDO, "LINK_INVALIDO", 404);
    throw new ErroConflito(MSG.LOTE_NAO_AGUARDA, "LOTE_NAO_AGUARDA");
}

function assinaturas(lote: LoteCertificado): Assinaturas {
    return {
        presidente: lote.presidente ? { nome: lote.presidente.nome, em: lote.presidente.em.toISOString() } : null,
        orientador: lote.orientadorEm && lote.orientadorNome ? { nome: lote.orientadorNome, em: lote.orientadorEm.toISOString() } : null,
    };
}

function meuItem(lote: LoteCertificado, item: ItemDoLote) {
    const assinado = lote.situacao === "assinado";
    return {
        codigoLote: lote.codigo,
        codigoProjeto: lote.codigoProjeto,
        projeto: lote.projetoNome,
        situacao: assinado ? "disponivel" : lote.situacao,
        inicio: item.inicio,
        fim: item.fim,
        horas: item.horas,
        tarefasSemHoras: item.tarefasSemHoras,
        codigoCertificado: assinado ? item.codigoCertificado : null,
    };
}

function itemDe(c: CertificadoCongelado): ItemDoLote {
    return {
        codigoUsuario: c.codigoUsuario,
        pessoa: c.pessoa,
        inicio: c.inicio,
        fim: c.fim,
        horas: c.horas,
        tarefasConcluidas: c.tarefasConcluidas,
        tarefasSemHoras: c.tarefasSemHoras,
        destaques: c.destaques,
        codigoCertificado: c.codigo,
    };
}

function publico(c: CertificadoCongelado, lote: LoteCertificado) {
    return {
        codigo: c.codigo,
        pessoa: c.pessoa,
        projeto: c.projeto,
        classe: c.classe,
        inicio: c.inicio,
        fim: c.fim,
        horas: c.horas,
        tarefasConcluidas: c.tarefasConcluidas,
        destaques: c.destaques,
        validacao: c.validacao,
        hash: c.hash,
        assinaturas: assinaturas(lote),
    };
}

/** "pr****@gmail.com": mostra só o começo do nome. */
export function mascararEmail(email: string): string {
    const [nome, dominio] = email.split("@");
    if (!dominio) return "";
    return `${nome.slice(0, 2)}${"*".repeat(Math.max(nome.length - 2, 2))}@${dominio}`;
}
