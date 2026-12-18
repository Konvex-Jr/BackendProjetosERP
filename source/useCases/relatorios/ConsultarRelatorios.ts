import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import StatusPessoa from "../../domain/enum/StatusPessoa";
import {
    AgruparResumo,
    Alcada,
    alcadaDe,
    calcularAlocacao,
    calcularContribuicao,
    calcularResumo,
    DadosRelatorio,
    Intervalo,
    Medida,
} from "../../domain/service/relatorios";
import { hoje } from "../../shared/datas";
import { ErroProibido } from "../../shared/erros/ErroProibido";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const MSG = MENSAGENS_DE_ERRO.RELATORIOS;
const DIA = 86_400_000;
const TIPOS_DO_RESUMO = ["criada", "enviada_analise", "aprovada", "devolvida"];
const iso = (d: Date) => d.toISOString().slice(0, 10);

function lerDia(valor: unknown): Date {
    const texto = String(valor ?? "");
    const data = new Date(`${texto}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || Number.isNaN(data.getTime()) || iso(data) !== texto) {
        throw new ErroValidacao(MSG.PERIODO_INVALIDO, "PERIODO_INVALIDO");
    }
    return data;
}

/** `de` e `ate` obrigatórios, `AAAA-MM-DD`, `de` ≤ `ate`, no máximo 5 anos. */
export function lerIntervalo(de: unknown, ate: unknown): Intervalo {
    const intervalo = { de: lerDia(de), ate: lerDia(ate) };
    const limite = new Date(intervalo.de);
    limite.setUTCFullYear(limite.getUTCFullYear() + 5);
    if (intervalo.ate.getTime() < intervalo.de.getTime() || intervalo.ate.getTime() > limite.getTime()) {
        throw new ErroValidacao(MSG.PERIODO_INVALIDO, "PERIODO_INVALIDO");
    }
    return intervalo;
}

export function lerAno(valor: unknown): number {
    const ateAno = hoje().getUTCFullYear() + 1;
    const ano = Number(valor);
    if (!/^\d{4}$/.test(String(valor ?? "")) || ano < 2020 || ano > ateAno)
        throw new ErroValidacao(MSG.ANO_INVALIDO(ateAno), "ANO_INVALIDO");
    return ano;
}

export function lerAgrupar(valor: unknown): AgruparResumo {
    if (valor === undefined || valor === "") return "area";
    if (valor !== "area" && valor !== "projeto") throw new ErroValidacao(MSG.AGRUPAR_INVALIDO(String(valor)), "AGRUPAR_INVALIDO");
    return valor;
}

/** Texto da classe pedida (sessão 35b); vazio = sem filtro. A existência é conferida no caso de uso. */
export function lerClasse(valor: unknown): string | null {
    return valor === undefined || valor === "" ? null : String(valor);
}

export function lerMedida(valor: unknown): Medida {
    if (valor === undefined || valor === "") return "concluidas";
    if (valor !== "concluidas" && valor !== "projetos") throw new ErroValidacao(MSG.MEDIDA_INVALIDA, "MEDIDA_INVALIDA");
    return valor;
}

/**
 * Relatórios da gestão (sessão 35a): carrega os dados pelos repositórios e calcula em `domain/service/relatorios`.
 * Números agregados, sem nome de tarefa nem de projeto: não passam por `acessoAoProjeto`, só pela alçada.
 */
export default class ConsultarRelatorios {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    async contribuicao(usuario: UsuarioAutenticado, intervalo: Intervalo, classe: string | null = null) {
        const { dados, alcada } = await this.carregar(usuario);
        await this.conferirClasse(classe);
        return { de: iso(intervalo.de), ate: iso(intervalo.ate), classe, pessoas: calcularContribuicao(dados, alcada, intervalo, classe) };
    }

    async alocacao(usuario: UsuarioAutenticado, ano: number, medida: Medida) {
        const { dados, alcada } = await this.carregar(usuario);
        return { ano, medida, pessoas: calcularAlocacao(dados, alcada, ano, medida) };
    }

    async resumo(usuario: UsuarioAutenticado, intervalo: Intervalo, agrupar: AgruparResumo = "area", classe: string | null = null) {
        const { dados, alcada } = await this.carregar(usuario);
        await this.conferirClasse(classe);
        // Folga de um dia em cada ponta: o dia de São Paulo de cada evento é decidido no cálculo.
        const eventos = await this.factory
            .criarTarefaEventoRepository()
            .listarNoIntervalo(new Date(intervalo.de.getTime() - DIA), new Date(intervalo.ate.getTime() + 2 * DIA), TIPOS_DO_RESUMO);
        return {
            de: iso(intervalo.de),
            ate: iso(intervalo.ate),
            agrupar,
            classe,
            ...calcularResumo(dados, eventos, alcada, intervalo, agrupar, classe),
        };
    }

    /** Classe que não existe = 400 (sessão 35b). Conferida depois da permissão: sem permissão continua 403. */
    private async conferirClasse(classe: string | null) {
        if (classe === null) return;
        if (!(await this.factory.criarClasseProjetoRepository().buscarPorCodigo(classe)))
            throw new ErroValidacao(MSG.CLASSE_INVALIDA(classe), "CLASSE_INVALIDA");
    }

    private async carregar(usuario: UsuarioAutenticado): Promise<{ dados: DadosRelatorio; alcada: Alcada }> {
        const areas = (await this.factory.criarAreaRepository().listar()).map((a) => ({
            codigo: a.codigo,
            nome: a.nome,
            codigoAreaPai: a.codigoAreaPai,
            ativa: a.ativa,
        }));
        const alcada = alcadaDe(usuario, areas);
        if (!alcada) throw new ErroProibido(MSG.SEM_PERMISSAO, "RELATORIOS_SEM_PERMISSAO");

        const projetosRepo = this.factory.criarProjetoRepository();
        const [usuarios, projetos, tarefas, capacitacoes, liderancas] = await Promise.all([
            this.factory.criarUsuarioRepository().listar(),
            projetosRepo.listar(),
            this.factory.criarTarefaRepository().listar(),
            this.factory.criarCapacitacaoRepository().listar(),
            projetosRepo.listarLiderancas(),
        ]);
        const periodoRepo = this.factory.criarPeriodoAreaRepository();
        const periodos = [
            ...(await periodoRepo.listarDasAreas(areas.map((a) => a.codigo))),
            // Quem é de outra área e participa de Projetos conta na área obrigatória (virtual, só leitura).
            ...(await periodoRepo.listarParticipantesDeProjetos()),
        ];

        const dados: DadosRelatorio = {
            areas,
            liderancas,
            hoje: hoje(),
            pessoas: usuarios.map((u) => ({
                codigo: u.codigo,
                nome: u.nome,
                foto: u.foto ?? null,
                naEj: STATUS_NA_EJ.includes(u.status as StatusPessoa),
            })),
            projetos: projetos.map((p) => ({
                codigo: p.codigo,
                nome: p.nome,
                codigoArea: p.area?.codigo ?? null,
                classe: p.classe?.codigo ?? null,
                dataInicio: p.dataInicio,
                dataFim: p.dataFim,
                geral: p.geralDaArea,
                participacoes: p.participacoes.map((m) => ({
                    codigoUsuario: m.usuario.codigo,
                    dataEntrada: m.dataEntrada,
                    dataSaida: m.dataSaida,
                })),
            })),
            tarefas: tarefas
                .filter((t) => t.projeto)
                .map((t) => ({
                    codigoProjeto: t.projeto.codigo,
                    responsaveis: t.responsaveis.map((r) => r.codigo),
                    status: t.status,
                    dataFim: t.dataFim,
                    dataConclusao: t.dataConclusao,
                    horasEstimadas: t.horasEstimadas,
                })),
            capacitacoes: capacitacoes.map((c) => ({
                data: c.data,
                instrutor: c.instrutor.codigo,
                presencas: c.inscricoes.map((i) => ({ codigoUsuario: i.usuario.codigo, presente: i.presente })),
            })),
            periodos: periodos.map((p) => ({ codigoUsuario: p.codigoUsuario, codigoArea: p.area.codigo, inicio: p.inicio, fim: p.fim })),
        };
        return { dados, alcada };
    }
}
