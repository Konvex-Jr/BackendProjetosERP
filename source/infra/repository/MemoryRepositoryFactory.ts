import TarefaEventoRepositoryMemory from "./memory/TarefaEventoRepositoryMemory";
import PermissoesRepositoryMemory from "./memory/PermissoesRepositoryMemory";
import AvisoRepositoryMemory from "./memory/AvisoRepositoryMemory";
import PausaRepositoryMemory from "./memory/PausaRepositoryMemory";
import AjudaRepositoryMemory from "./memory/AjudaRepositoryMemory";
import SugestaoRepositoryMemory from "./memory/SugestaoRepositoryMemory";
import ConfigAvisosRepositoryMemory from "./memory/ConfigAvisosRepositoryMemory";
import EmailPendenteRepositoryMemory from "./memory/EmailPendenteRepositoryMemory";
import RotinaExecucaoRepositoryMemory from "./memory/RotinaExecucaoRepositoryMemory";
import GoogleContaRepositoryMemory from "./memory/GoogleContaRepositoryMemory";
import ReuniaoRepositoryMemory from "./memory/ReuniaoRepositoryMemory";
import EnvioEmailMemoria from "../email/EnvioEmailMemoria";
import GoogleAgendaInterface from "../../domain/interfaces/GoogleAgendaInterface";
import GoogleAgendaSimulada from "../google/GoogleAgendaSimulada";
import RegrasPrecificacaoRepositoryMemory from "./memory/RegrasPrecificacaoRepositoryMemory";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import UsuarioRepositoryInterface from "../../domain/interfaces/UsuarioRepositoryInterface";
import SenioridadeRepositoryInterface from "../../domain/interfaces/SenioridadeRepositoryInterface";
import ProjetoRepositoryInterface from "../../domain/interfaces/ProjetoRepositoryInterface";
import TarefaRepositoryInterface from "../../domain/interfaces/TarefaRepositoryInterface";
import CapacitacaoRepositoryInterface from "../../domain/interfaces/CapacitacaoRepositoryInterface";
import CapacitacaoFeedbackRepositoryInterface from "../../domain/interfaces/CapacitacaoFeedbackRepositoryInterface";
import ColunaProjetoRepositoryInterface from "../../domain/interfaces/ColunaProjetoRepositoryInterface";
import ColunaProjetoRepositoryMemory from "./memory/ColunaProjetoRepositoryMemory";
import FaseProjetoRepositoryInterface from "../../domain/interfaces/FaseProjetoRepositoryInterface";
import FaseProjetoRepositoryMemory from "./memory/FaseProjetoRepositoryMemory";
import RequisitoRepositoryInterface from "../../domain/interfaces/RequisitoRepositoryInterface";
import RequisitoRepositoryMemory from "./memory/RequisitoRepositoryMemory";
import UsuarioRepositoryMemory from "./memory/UsuarioRepositoryMemory";
import SenioridadeRepositoryMemory from "./memory/SenioridadeRepositoryMemory";
import ClasseProjetoRepositoryMemory from "./memory/ClasseProjetoRepositoryMemory";
import ProjetoRepositoryMemory from "./memory/ProjetoRepositoryMemory";
import TarefaRepositoryMemory from "./memory/TarefaRepositoryMemory";
import CapacitacaoRepositoryMemory from "./memory/CapacitacaoRepositoryMemory";
import CapacitacaoFeedbackRepositoryMemory from "./memory/CapacitacaoFeedbackRepositoryMemory";
import BibliotecaRepositoryMemory from "./memory/BibliotecaRepositoryMemory";
import AnexoRepositoryMemory from "./memory/AnexoRepositoryMemory";
import ArmazenamentoAnexosMemoria from "../arquivos/ArmazenamentoAnexosMemoria";
import ArmazenamentoFotosMemoria from "../arquivos/ArmazenamentoFotosMemoria";
import AreaRepositoryMemory from "./memory/AreaRepositoryMemory";
import CargoRepositoryMemory from "./memory/CargoRepositoryMemory";
import PeriodoAreaRepositoryMemory from "./memory/PeriodoAreaRepositoryMemory";
import PedidoPeriodoRepositoryMemory from "./memory/PedidoPeriodoRepositoryMemory";
import LinkSenhaRepositoryMemory from "./memory/LinkSenhaRepositoryMemory";
import RefreshTokenRepositoryMemory from "./memory/RefreshTokenRepositoryMemory";
import ComentarioTarefaRepositoryMemory from "./memory/ComentarioTarefaRepositoryMemory";

/**
 * Repositórios em memória, para os testes rodarem rápido e sem PostgreSQL. Ao contrário da
 * versão em banco, cada repositório é criado uma vez e devolvido sempre o mesmo: é a instância
 * que guarda os dados, então todos os casos de uso de um teste precisam enxergar a mesma.
 * Uma factory nova = banco vazio (cada teste cria a sua).
 */
export default class MemoryRepositoryFactory implements RepositoryFactoryInterface {
    private readonly usuarioRepository: UsuarioRepositoryInterface;
    private readonly senioridadeRepository: SenioridadeRepositoryInterface;
    private readonly projetoRepository: ProjetoRepositoryInterface;
    private readonly tarefaRepository: TarefaRepositoryInterface;
    private readonly colunaProjetoRepository: ColunaProjetoRepositoryInterface;
    private readonly faseProjetoRepository: FaseProjetoRepositoryInterface;
    private readonly requisitoRepository: RequisitoRepositoryInterface;
    private readonly capacitacaoRepository: CapacitacaoRepositoryInterface;
    private readonly capacitacaoFeedbackRepository: CapacitacaoFeedbackRepositoryInterface;

    constructor() {
        this.usuarioRepository = new UsuarioRepositoryMemory();
        this.senioridadeRepository = new SenioridadeRepositoryMemory();
        this.projetoRepository = new ProjetoRepositoryMemory(this.periodoAreaRepository, this.areaRepository, this.usuarioRepository);
        this.tarefaRepository = new TarefaRepositoryMemory((codigo) => this.tarefaEventoRepository.desligarTarefa(codigo));
        this.colunaProjetoRepository = new ColunaProjetoRepositoryMemory(this.projetoRepository, this.tarefaRepository);
        this.faseProjetoRepository = new FaseProjetoRepositoryMemory(this.tarefaRepository, this.projetoRepository);
        this.requisitoRepository = new RequisitoRepositoryMemory(this.tarefaRepository, this.projetoRepository);
        this.capacitacaoRepository = new CapacitacaoRepositoryMemory();
        this.capacitacaoFeedbackRepository = new CapacitacaoFeedbackRepositoryMemory();
    }

    criarUsuarioRepository(): UsuarioRepositoryInterface {
        return this.usuarioRepository;
    }

    criarSenioridadeRepository(): SenioridadeRepositoryInterface {
        return this.senioridadeRepository;
    }

    criarProjetoRepository(): ProjetoRepositoryInterface {
        return this.projetoRepository;
    }

    criarTarefaRepository(): TarefaRepositoryInterface {
        return this.tarefaRepository;
    }

    criarColunaProjetoRepository(): ColunaProjetoRepositoryInterface {
        return this.colunaProjetoRepository;
    }

    criarFaseProjetoRepository(): FaseProjetoRepositoryInterface {
        return this.faseProjetoRepository;
    }

    criarRequisitoRepository(): RequisitoRepositoryInterface {
        return this.requisitoRepository;
    }

    criarCapacitacaoRepository(): CapacitacaoRepositoryInterface {
        return this.capacitacaoRepository;
    }

    criarCapacitacaoFeedbackRepository(): CapacitacaoFeedbackRepositoryInterface {
        return this.capacitacaoFeedbackRepository;
    }

    private readonly areaRepository = new AreaRepositoryMemory();
    private readonly cargoRepository = new CargoRepositoryMemory();
    private readonly permissoesRepository = new PermissoesRepositoryMemory();
    private readonly classeProjetoRepository = new ClasseProjetoRepositoryMemory();
    private readonly regrasPrecificacaoRepository = new RegrasPrecificacaoRepositoryMemory();
    private readonly periodoAreaRepository = new PeriodoAreaRepositoryMemory({
        areas: this.areaRepository,
        cargos: this.cargoRepository,
        permissoes: this.permissoesRepository,
        usuarios: () => this.usuarioRepository,
    });
    private readonly pedidoPeriodoRepository = new PedidoPeriodoRepositoryMemory();
    private readonly refreshTokenRepository = new RefreshTokenRepositoryMemory();
    private readonly linkSenhaRepository = new LinkSenhaRepositoryMemory();
    private readonly avisoRepository = new AvisoRepositoryMemory();
    private readonly emailPendenteRepository = new EmailPendenteRepositoryMemory();
    private readonly configAvisosRepository = new ConfigAvisosRepositoryMemory();
    private readonly pausaRepository = new PausaRepositoryMemory();
    private readonly ajudaRepository = new AjudaRepositoryMemory();
    private readonly sugestaoRepository = new SugestaoRepositoryMemory();
    private readonly rotinaExecucaoRepository = new RotinaExecucaoRepositoryMemory();
    private readonly tarefaEventoRepository = new TarefaEventoRepositoryMemory();
    private readonly reuniaoRepository = new ReuniaoRepositoryMemory();
    private readonly googleContaRepository = new GoogleContaRepositoryMemory();
    private readonly comentarioTarefaRepository = new ComentarioTarefaRepositoryMemory();
    private readonly bibliotecaRepository = new BibliotecaRepositoryMemory();
    private readonly anexoRepository = new AnexoRepositoryMemory();
    /** Público para os testes conferirem quais arquivos foram gravados ou apagados. */
    readonly armazenamentoAnexos = new ArmazenamentoAnexosMemoria();

    criarAnexoRepository() {
        return this.anexoRepository;
    }

    criarArmazenamentoAnexos() {
        return this.armazenamentoAnexos;
    }

    /** Público para os testes conferirem quais fotos foram gravadas ou apagadas. */
    readonly armazenamentoFotos = new ArmazenamentoFotosMemoria();

    criarArmazenamentoFotos() {
        return this.armazenamentoFotos;
    }

    /** Público para os testes conferirem os e-mails enviados. */
    readonly envioEmail = new EnvioEmailMemoria();

    criarEnvioEmail() {
        return this.envioEmail;
    }

    /** Público e substituível: os testes programam a simulada ou trocam por uma indisponível. */
    googleAgenda: GoogleAgendaInterface = new GoogleAgendaSimulada();

    criarGoogleAgenda() {
        return this.googleAgenda;
    }

    /** Na memória não há transação: roda direto. Quem usa confere tudo o que pode falhar antes de gravar. */
    async emTransacao<T>(operacao: (factory: RepositoryFactoryInterface) => Promise<T>): Promise<T> {
        return operacao(this);
    }

    criarBibliotecaRepository() {
        return this.bibliotecaRepository;
    }

    criarAreaRepository() {
        return this.areaRepository;
    }

    criarCargoRepository() {
        return this.cargoRepository;
    }

    criarPermissoesRepository() {
        return this.permissoesRepository;
    }

    criarClasseProjetoRepository() {
        return this.classeProjetoRepository;
    }

    criarRegrasPrecificacaoRepository() {
        return this.regrasPrecificacaoRepository;
    }

    criarPeriodoAreaRepository() {
        return this.periodoAreaRepository;
    }

    criarPedidoPeriodoRepository() {
        return this.pedidoPeriodoRepository;
    }

    criarComentarioTarefaRepository() {
        return this.comentarioTarefaRepository;
    }

    criarRefreshTokenRepository() {
        return this.refreshTokenRepository;
    }

    criarLinkSenhaRepository() {
        return this.linkSenhaRepository;
    }

    criarTarefaEventoRepository() {
        return this.tarefaEventoRepository;
    }

    criarAvisoRepository() {
        return this.avisoRepository;
    }

    criarEmailPendenteRepository() {
        return this.emailPendenteRepository;
    }

    criarPausaRepository() {
        return this.pausaRepository;
    }

    criarAjudaRepository() {
        return this.ajudaRepository;
    }

    criarSugestaoRepository() {
        return this.sugestaoRepository;
    }

    criarConfigAvisosRepository() {
        return this.configAvisosRepository;
    }

    criarRotinaExecucaoRepository() {
        return this.rotinaExecucaoRepository;
    }

    criarGoogleContaRepository() {
        return this.googleContaRepository;
    }

    criarReuniaoRepository() {
        return this.reuniaoRepository;
    }
}
