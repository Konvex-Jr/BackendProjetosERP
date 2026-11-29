import RepositoryFactoryInterface from "../../../domain/interfaces/RepositoryFactoryInterface";
import Http from "../Http";
import ModelRoutes from "./ModelRoutes";
import ConsultarOcupacao, { Periodo } from "../../../useCases/tarefas/ConsultarOcupacao";
import { exigirAutenticado } from "../../../shared/seguranca/permissoes";
import { ErroValidacao } from "../../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../../shared/erros/mensagensDeErro";

/** Uma data `AAAA-MM-DD` da query que existe; ausente = undefined. */
function lerDia(valor: unknown, campo: "de" | "ate"): Date | undefined {
    if (valor === undefined || valor === "") return undefined;
    const texto = String(valor);
    const data = new Date(`${texto}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== texto) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.OCUPACAO.PERIODO_INVALIDO(campo), "PERIODO_INVALIDO");
    }
    return data;
}

/** `de` e `ate` da query (sem limite de tamanho; sessão 32b). Os dois ausentes = semana de hoje; um só = o mesmo dia nas duas pontas. */
export function lerPeriodo(query: any): Periodo | undefined {
    const de = lerDia(query?.de, "de");
    const ate = lerDia(query?.ate, "ate");
    if (!de && !ate) return undefined;
    const periodo = { de: (de ?? ate)!, ate: (ate ?? de)! };
    if (periodo.ate.getTime() < periodo.de.getTime()) {
        throw new ErroValidacao(MENSAGENS_DE_ERRO.OCUPACAO.PERIODO_INVALIDO("periodo"), "PERIODO_INVALIDO");
    }
    return periodo;
}

/** Ocupação por contagem (sessão 32b): as contagens são de todo logado; o detalhe respeita o sigilo (ConsultarOcupacao). */
export default class OcupacaoRoutes implements ModelRoutes {
    constructor(
        private readonly http: Http,
        private readonly factory: RepositoryFactoryInterface,
    ) {}

    init(): void {
        this.http.route("get", "/ocupacao", true, async (_params: any, body: any, query: any) => {
            exigirAutenticado(body?.user);
            return new ConsultarOcupacao(this.factory).todas(lerPeriodo(query));
        });

        this.http.route("get", "/ocupacao/:codigoUsuario", true, async (params: any, body: any, query: any) => {
            const usuario = exigirAutenticado(body?.user);
            return new ConsultarOcupacao(this.factory).dePessoa(usuario, params.codigoUsuario, lerPeriodo(query));
        });
    }
}
