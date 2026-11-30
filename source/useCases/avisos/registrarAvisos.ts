import Capacitacao from "../../domain/entity/Capacitacao";
import Projeto from "../../domain/entity/Projeto";
import { Permissao } from "../../shared/seguranca/catalogoPermissoes";
import { permissoesEfetivas } from "../../shared/seguranca/permissoesEfetivas";
import { areasDaInovacao } from "../../shared/seguranca/regrasTarefa";
import Tarefa from "../../domain/entity/Tarefa";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";

/** Um aviso por responsável novo (estava fora em `antes`, está em `depois`), exceto o autor. `antes` null = criação. */
export async function avisarTarefaRecebida(
    factory: RepositoryFactoryInterface,
    antes: Tarefa | null,
    depois: Tarefa,
    codigoAutor: string,
): Promise<void> {
    const tinham = new Set((antes?.responsaveis ?? []).map((r) => r.codigo));
    const novos = depois.responsaveis.filter((r) => !tinham.has(r.codigo) && r.codigo !== codigoAutor);
    if (!novos.length) return;
    await gravarAvisosEEmails(
        factory,
        novos.map((r) => ({
            codigoUsuario: r.codigo,
            tipo: "tarefa_recebida" as const,
            codigoTarefa: depois.codigo,
            codigoCapacitacao: null,
            codigoAutor,
        })),
    );
}

type TipoAvisoDeTarefa = "tarefa_recebida" | "tarefa_para_aprovar" | "tarefa_aprovada" | "tarefa_devolvida";

/**
 * Grava os avisos de tarefa e enfileira um e-mail por destinatário, na mesma conexão (o rollback desfaz os dois).
 * O repositório de avisos não devolve quais linhas gravou (o índice único de `tarefa_recebida` não lido ignora
 * repetidas), então o e-mail vai para todo destinatário que o código decidiu avisar. O filtro de pessoa fica no envio.
 */
async function gravarAvisosEEmails(
    factory: RepositoryFactoryInterface,
    avisos: { codigoUsuario: string; tipo: TipoAvisoDeTarefa; codigoTarefa: string; codigoCapacitacao: null; codigoAutor: string | null }[],
): Promise<void> {
    await factory.criarAvisoRepository().criarVarios(avisos);
    await factory.criarEmailPendenteRepository().enfileirar(
        avisos.map((a) => ({
            codigoUsuario: a.codigoUsuario,
            tipo: a.tipo,
            codigoTarefa: a.codigoTarefa,
            codigoAutor: a.codigoAutor,
            diaPrazo: null,
        })),
    );
}

/** Todas as pessoas ativas com status na EJ (`STATUS_NA_EJ`, inclui trainee), exceto o autor. */
export async function avisarCapacitacaoNova(
    factory: RepositoryFactoryInterface,
    capacitacao: Capacitacao,
    codigoAutor: string,
): Promise<void> {
    const pessoas = await factory.criarUsuarioRepository().listar({ status: STATUS_NA_EJ });
    const alvos = pessoas.filter((p) => p.ativo && !p.convitePendente && p.codigo !== codigoAutor);
    if (!alvos.length) return;
    await factory.criarAvisoRepository().criarVarios(
        alvos.map((p) => ({
            codigoUsuario: p.codigo,
            tipo: "capacitacao_nova" as const,
            codigoTarefa: null,
            codigoCapacitacao: capacitacao.codigo,
            codigoAutor,
        })),
    );
}

/**
 * Sessão 32a: avisos da aprovação. "pedido" (a tarefa foi para Em análise) avisa quem aprova: o líder do projeto
 * comum, se ele pode aprovar aquele pedido; senão quem tem `tarefas.aprovar` pelo cargo na área do projeto; se
 * ninguém, quem abre todos os projetos e aprova. "aprovada"/"devolvida" avisam os responsáveis. Nunca o autor.
 */
export async function avisarAprovacao(
    factory: RepositoryFactoryInterface,
    efeito: "pedido" | "aprovada" | "devolvida",
    tarefa: Tarefa,
    projeto: Projeto,
    codigoAutor: string | null,
): Promise<void> {
    let destinatarios: string[];
    if (efeito !== "pedido") {
        destinatarios = tarefa.responsaveis.map((r) => r.codigo);
    } else {
        destinatarios = await quemAprova(factory, tarefa, projeto);
    }
    const alvos = [...new Set(destinatarios)].filter((c) => c !== codigoAutor);
    if (!alvos.length) return;
    const tipo = efeito === "pedido" ? "tarefa_para_aprovar" : efeito === "aprovada" ? "tarefa_aprovada" : "tarefa_devolvida";
    await gravarAvisosEEmails(
        factory,
        alvos.map((codigoUsuario) => ({ codigoUsuario, tipo, codigoTarefa: tarefa.codigo, codigoCapacitacao: null, codigoAutor })),
    );
}

async function quemAprova(factory: RepositoryFactoryInterface, tarefa: Tarefa, projeto: Projeto): Promise<string[]> {
    const areas = await factory.criarAreaRepository().listar();
    const daInovacao = !!projeto.area && areasDaInovacao(areas).has(projeto.area.codigo);
    const lider = projeto.lider;
    const liderResponsavel = !!lider && tarefa.responsaveis.some((r) => r.codigo === lider.codigo);
    if (lider && !projeto.geralDaArea && !daInovacao && !liderResponsavel) return [lider.codigo];

    // Quem tem cargo aberto (gestão: posição 1 a 3) e as permissões, lidas como o AuthExpress lê.
    const usuarios = new Map((await factory.criarUsuarioRepository().listar({ status: STATUS_NA_EJ })).map((u) => [u.codigo, u]));
    const abertos = await factory.criarPeriodoAreaRepository().listarAbertosDe([...usuarios.keys()]);
    const candidatos = [...new Set(abertos.filter((p) => p.cargo && p.cargo.posicao <= 3).map((p) => p.codigoUsuario))];
    const comPermissoes = await Promise.all(
        candidatos
            .map((c) => usuarios.get(c)!)
            .filter((u) => u.ativo && !u.convitePendente)
            .map(async (u) => ({ u, p: await permissoesEfetivas(u, factory) })),
    );
    const aprova = comPermissoes.filter((x) => x.p.permissoes.includes(Permissao.TAREFAS_APROVAR));
    const daArea = aprova.filter(
        (x) =>
            !!projeto.area &&
            x.p.permissoes.includes(Permissao.PROJETOS_ABRIR_DA_AREA) &&
            (x.p.cargoEmProjetos ?? x.p.cargo)?.codigoArea === projeto.area.codigo,
    );
    if (daArea.length) return daArea.map((x) => x.u.codigo);
    return aprova.filter((x) => x.p.permissoes.includes(Permissao.PROJETOS_ABRIR_TODOS)).map((x) => x.u.codigo);
}
