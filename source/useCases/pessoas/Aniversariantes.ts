import { diaDeSaoPaulo, ehAniversarioEm } from "../../domain/service/aniversario";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { preencherAreasAtuais } from "./areasAtuais";

export interface Aniversariante {
    codigo: string;
    nome: string;
    nomeExibicao: string | null;
    foto: string | null;
    /** Cargo e área como o topo da tela mostra (`cargoExibido`); nulos para quem não tem cargo. */
    cargo: string | null;
    area: string | null;
}

export interface AniversariantesDoDia {
    /** Hoje em São Paulo (`AAAA-MM-DD`). */
    dia: string;
    /** Quem pede já viu a tela de parabéns hoje. */
    visto: boolean;
    pessoas: Aniversariante[];
}

/**
 * Sessão 34a: quem faz aniversário hoje (dia de São Paulo) e se quem pede já viu a tela de parabéns.
 * De todo logado. Só mês e dia contam: o ano de nascimento e a idade nunca saem daqui.
 */
export default class Aniversariantes {
    constructor(
        private readonly factory: RepositoryFactoryInterface,
        private readonly agora: () => Date = () => new Date(),
    ) {}

    async hoje(codigoUsuario: string): Promise<AniversariantesDoDia> {
        const dia = diaDeSaoPaulo(this.agora());
        const usuarios = this.factory.criarUsuarioRepository();
        const eu = await usuarios.buscarPorCodigo(codigoUsuario);
        if (!eu) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);
        const doDia = (await usuarios.listar({ status: STATUS_NA_EJ })).filter((u) => u.nascimento && ehAniversarioEm(u.nascimento, dia));
        const pessoas = (await preencherAreasAtuais(this.factory, doDia)).map((u) => ({
            codigo: u.codigo,
            nome: u.nome,
            nomeExibicao: u.nomeExibicao,
            foto: u.foto,
            cargo: u.cargoExibido?.nome ?? null,
            area: u.cargoExibido?.area ?? null,
        }));
        return { dia, visto: eu.parabensVistoEm === dia, pessoas };
    }

    /**
     * Grava o dia que a tela mostrou (`diaMostrado`, o `dia` devolvido por `hoje`), não o dia do clique: quem abre a
     * tela às 23h59 e fecha depois da meia-noite ainda vê os parabéns do dia seguinte. Só vale hoje ou ontem;
     * ausente ou outro valor conta como hoje.
     */
    async marcarVisto(codigoUsuario: string, diaMostrado?: unknown): Promise<void> {
        const agora = this.agora();
        const hoje = diaDeSaoPaulo(agora);
        const ontem = diaDeSaoPaulo(new Date(agora.getTime() - 24 * 60 * 60 * 1000));
        const dia = diaMostrado === ontem ? ontem : hoje;
        await this.factory.criarUsuarioRepository().marcarParabensVisto(codigoUsuario, dia);
    }
}
