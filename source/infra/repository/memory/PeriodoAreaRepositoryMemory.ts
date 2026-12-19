import PeriodoArea, { erroSobreposicao, sobrepoe } from "../../../domain/entity/PeriodoArea";
import PeriodoAreaRepositoryInterface from "../../../domain/interfaces/PeriodoAreaRepositoryInterface";
import AreaRepositoryInterface from "../../../domain/interfaces/AreaRepositoryInterface";
import CargoRepositoryInterface from "../../../domain/interfaces/CargoRepositoryInterface";
import PermissoesRepositoryInterface from "../../../domain/interfaces/PermissoesRepositoryInterface";
import UsuarioRepositoryInterface from "../../../domain/interfaces/UsuarioRepositoryInterface";
import StatusPessoa, { STATUS_NA_EJ } from "../../../domain/enum/StatusPessoa";
import { arvoreObrigatoria } from "../../../domain/entity/Area";
import { ErroConflito } from "../../../shared/erros/ErroConflito";
import { ErroNaoEncontrado } from "../../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";
import { Permissao } from "../../../shared/seguranca/catalogoPermissoes";

const UM_DIA = 86_400_000;

/** Ordem da trajetória: abertos primeiro, depois por início decrescente. */
function ordenar(a: PeriodoArea, b: PeriodoArea): number {
    if (a.aberto !== b.aberto) return a.aberto ? -1 : 1;
    return b.inicio.getTime() - a.inicio.getTime();
}

export default class PeriodoAreaRepositoryMemory implements PeriodoAreaRepositoryInterface {
    private periodos: PeriodoArea[] = [];

    /** Sem as dependências, `listarParticipantesDeProjetos` devolve vazio (testes que só gravam períodos). */
    constructor(
        private readonly apoio: {
            areas: AreaRepositoryInterface;
            cargos: CargoRepositoryInterface;
            permissoes: PermissoesRepositoryInterface;
            usuarios: () => UsuarioRepositoryInterface;
        } | null = null,
    ) {}

    async listarDe(codigoUsuario: string): Promise<PeriodoArea[]> {
        return this.periodos.filter((p) => p.codigoUsuario === codigoUsuario).sort(ordenar);
    }

    async listarAbertosDe(codigosUsuario: string[]): Promise<PeriodoArea[]> {
        return this.periodos
            .filter((p) => p.aberto && codigosUsuario.includes(p.codigoUsuario))
            .sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.area.nome.localeCompare(b.area.nome));
    }

    async listarDasAreas(codigosArea: string[]): Promise<PeriodoArea[]> {
        return this.periodos.filter((p) => codigosArea.includes(p.area.codigo)).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    }

    async listarAbertosQueLideram(): Promise<PeriodoArea[]> {
        return this.periodos
            .filter((p) => p.aberto && p.cargo?.lideraArea === true)
            .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    }

    async listarParticipantesDeProjetos(): Promise<PeriodoArea[]> {
        if (!this.apoio) return [];
        const areas = await this.apoio.areas.listar();
        const obrigatoria = areas.find((a) => a.obrigatoria && a.ativa);
        const cargos = await this.apoio.cargos.listar();
        const assessor = cargos.find((c) => c.ativo && c.posicao === 4 && c.nome.toLowerCase() === "assessor");
        if (!obrigatoria || !assessor) return [];
        const arvore = arvoreObrigatoria(areas);
        const semCargo = await this.apoio.permissoes.conjunto("sem_cargo");
        const trainee = await this.apoio.permissoes.conjunto("trainee");
        const virtuais: PeriodoArea[] = [];
        for (const p of this.periodos.filter((x) => x.aberto && !arvore.has(x.area.codigo))) {
            const pessoa = await this.apoio.usuarios().buscarPorCodigo(p.codigoUsuario);
            if (!pessoa || !STATUS_NA_EJ.includes(pessoa.status)) continue;
            const cargoAtual = p.cargo ? ((await this.apoio.cargos.buscarPorCodigo(p.cargo.codigo)) ?? p.cargo) : null;
            const permissoes: readonly string[] =
                pessoa.status === StatusPessoa.TRAINEE ? trainee : cargoAtual ? cargoAtual.permissoes : semCargo;
            if (!permissoes.includes(Permissao.PROJETOS_PARTICIPAR)) continue;
            virtuais.push(PeriodoArea.carregar(p.codigoUsuario, obrigatoria, assessor, p.inicio, null, null, `virtual:${p.codigoUsuario}`));
        }
        return virtuais.sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.codigoUsuario.localeCompare(b.codigoUsuario));
    }

    async buscarPorCodigo(codigo: string): Promise<PeriodoArea | null> {
        return this.periodos.find((p) => p.codigo === codigo) ?? null;
    }

    async criar(periodo: PeriodoArea): Promise<PeriodoArea> {
        this.conferirAbertoUnico(periodo);
        this.conferirSobreposicao(periodo);
        this.periodos.push(periodo);
        return periodo;
    }

    async editar(periodo: PeriodoArea): Promise<PeriodoArea> {
        const indice = this.periodos.findIndex((p) => p.codigo === periodo.codigo);
        if (indice === -1) throw new ErroNaoEncontrado("Período não encontrado.");
        this.conferirAbertoUnico(periodo);
        this.conferirSobreposicao(periodo);
        this.periodos[indice] = periodo;
        return periodo;
    }

    async excluir(codigo: string): Promise<void> {
        const antes = this.periodos.length;
        this.periodos = this.periodos.filter((p) => p.codigo !== codigo);
        if (this.periodos.length === antes) throw new ErroNaoEncontrado("Período não encontrado.");
    }

    async encerrarAbertosDe(codigoUsuario: string, fim: Date): Promise<number> {
        let encerrados = 0;
        this.periodos = this.periodos.map((p) => {
            if (p.codigoUsuario !== codigoUsuario || !p.aberto) return p;
            encerrados++;
            const dia = new Date(Math.max(fim.getTime(), p.inicio.getTime() + UM_DIA));
            // carregar: o fim pode ser amanhã (início hoje), como no banco.
            return PeriodoArea.carregar(p.codigoUsuario, p.area, p.cargo, p.inicio, dia, p.codigoRegistradoPor, p.codigo);
        });
        return encerrados;
    }

    /** Faz o papel do índice periodos_area_um_aberto (042). */
    private conferirAbertoUnico(periodo: PeriodoArea): void {
        if (!periodo.aberto) return;
        if (this.periodos.some((p) => p.codigo !== periodo.codigo && p.aberto && p.codigoUsuario === periodo.codigoUsuario)) {
            throw new ErroConflito(MENSAGENS_DE_ERRO.PERIODO.ABERTO_DUPLICADO, "PERIODO_ABERTO_DUPLICADO");
        }
    }

    /** Faz o papel da constraint de exclusão do banco. */
    private conferirSobreposicao(periodo: PeriodoArea): void {
        const conflito = this.periodos.find(
            (p) =>
                p.codigo !== periodo.codigo &&
                p.codigoUsuario === periodo.codigoUsuario &&
                p.area.codigo === periodo.area.codigo &&
                sobrepoe(p, periodo),
        );
        if (conflito) throw erroSobreposicao(conflito);
    }
}
