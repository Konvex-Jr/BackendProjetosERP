import Area from "../../domain/entity/Area";
import Cargo from "../../domain/entity/Cargo";
import PeriodoArea from "../../domain/entity/PeriodoArea";
import Usuario from "../../domain/entity/Usuario";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";
import { hoje } from "../../shared/datas";
import { ErroNaoEncontrado } from "../../shared/erros/ErroNaoEncontrado";
import { ErroValidacao } from "../../shared/erros/ErroValidacao";
import { MENSAGENS_DE_ERRO } from "../../shared/erros/mensagensDeErro";
import { exigirDarCargo } from "../../shared/seguranca/hierarquia";
import { UsuarioAutenticado } from "../../shared/seguranca/permissoes";

const M = MENSAGENS_DE_ERRO.PERIODO;

/** Área e cargo pedidos no cadastro; ausente = mantém o atual. */
export interface AreaECargoEntrada {
    codigoArea?: string | null;
    codigoCargo?: string | null;
}

/**
 * Sessão 37: cada pessoa na EJ tem uma área e um cargo atuais, mudados no cadastro. `periodos_area` guarda o
 * histórico sem mostrar: no máximo um período aberto por pessoa, sempre com cargo (índice e CHECK da 042).
 * As permissões de quem gere a pessoa ficam na rota (`exigirGerirPessoa`); aqui, a regra do cargo dado
 * (`exigirDarCargo`) e a do presidente vago, que dependem do que foi pedido.
 */
export default class GerirPeriodosArea {
    constructor(private readonly factory: RepositoryFactoryInterface) {}

    /**
     * Muda a área e/ou o cargo atuais: nada mudou = devolve o aberto; aberto que começou hoje = atualiza a linha
     * (sem período vazio); senão encerra hoje e abre outro desde hoje. Chamar dentro de uma transação (`factory`
     * = a da transação): a pessoa fica travada até o COMMIT. `quem` null = o próprio sistema (sem hierarquia).
     */
    async mudarAreaECargo(codigoUsuario: string, entrada: AreaECargoEntrada, quem: UsuarioAutenticado | null): Promise<PeriodoArea | null> {
        // Trava antes de ler: uma saída da EJ que terminou enquanto esperávamos já aparece no status lido.
        await this.factory.criarUsuarioRepository().travar(codigoUsuario);
        const pessoa = await this.pessoa(codigoUsuario);
        const atual = await this.abertoDe(codigoUsuario);
        const codigoArea = texto(entrada.codigoArea) ?? atual?.area.codigo ?? null;
        const codigoCargo = texto(entrada.codigoCargo) ?? atual?.cargo?.codigo ?? null;
        if (atual && codigoArea === atual.area.codigo && codigoCargo === (atual.cargo?.codigo ?? null)) return atual;
        if (!STATUS_NA_EJ.includes(pessoa.status)) throw new ErroValidacao(M.PESSOA_FORA_DA_EJ, "PESSOA_FORA_DA_EJ");

        const { area, cargo } = await this.lerAreaECargo({ codigoArea, codigoCargo }, atual);
        if (quem && cargo.codigo !== atual?.cargo?.codigo) exigirDarCargo(quem, cargo);
        if (atual && cargo.codigo !== atual.cargo?.codigo) await this.exigirPresidenteNaoVago(atual);

        const periodos = this.factory.criarPeriodoAreaRepository();
        const dia = hoje();
        if (!atual) return periodos.criar(new PeriodoArea(codigoUsuario, area, cargo, dia, null, quem?.codigo ?? null));
        if (atual.inicio.getTime() >= dia.getTime()) return periodos.editar(atual.copiar({ area, cargo }));
        await periodos.editar(atual.copiar({ fim: dia }));
        return periodos.criar(new PeriodoArea(codigoUsuario, area, cargo, dia, null, quem?.codigo ?? null));
    }

    /**
     * Entrada na EJ (convite) e volta (inativo → ativo): abre o período desde `inicio` com a área e o cargo
     * pedidos ou, sem eles, Assessor na área obrigatória (sem área obrigatória ou sem Assessor: nenhum).
     * Chamar depois de `conferirEntrada`, que lê e barra antes de gravar a pessoa.
     */
    async abrir(
        usuario: Usuario,
        escolha: { area: Area; cargo: Cargo } | null,
        inicio: Date,
        quem: UsuarioAutenticado | null,
    ): Promise<void> {
        if (!STATUS_NA_EJ.includes(usuario.status)) return;
        const destino = escolha ?? (await this.padrao());
        if (!destino) return;
        const periodos = this.factory.criarPeriodoAreaRepository();
        for (const aberto of await periodos.listarAbertosDe([usuario.codigo])) await periodos.editar(aberto.copiar({ fim: hoje() }));
        const dia = hoje();
        const comeco = inicio.getTime() > dia.getTime() ? dia : inicio;
        await periodos.criar(new PeriodoArea(usuario.codigo, destino.area, destino.cargo, comeco, null, quem?.codigo ?? null));
    }

    /** Lê e confere a área e o cargo pedidos na entrada ou na volta (nenhum dos dois = o padrão, conferido e null aqui). */
    async conferirEntrada(entrada: AreaECargoEntrada, quem: UsuarioAutenticado | null): Promise<{ area: Area; cargo: Cargo } | null> {
        if (!texto(entrada.codigoArea) && !texto(entrada.codigoCargo)) {
            // O padrão (Assessor) também é cargo dado: quem está abaixo dele não o dá na volta à EJ.
            const padrao = await this.padrao();
            if (quem && padrao) exigirDarCargo(quem, padrao.cargo);
            return null;
        }
        const escolha = await this.lerAreaECargo({ codigoArea: texto(entrada.codigoArea), codigoCargo: texto(entrada.codigoCargo) }, null);
        if (quem) exigirDarCargo(quem, escolha.cargo);
        return escolha;
    }

    /** Assessor (ativo, posição 4) na área obrigatória ativa; a mesma busca da entrada desde a 32a. */
    private async padrao(): Promise<{ area: Area; cargo: Cargo } | null> {
        const area = (await this.factory.criarAreaRepository().listar()).find((a) => a.obrigatoria && a.ativa);
        const cargo = (await this.factory.criarCargoRepository().listar()).find(
            (c) => c.ativo && c.posicao === 4 && c.nome.toLowerCase() === "assessor",
        );
        return area && cargo ? { area, cargo } : null;
    }

    /** Área e cargo existentes e ativos; os que já são os atuais da pessoa não são conferidos de novo. */
    private async lerAreaECargo(
        entrada: { codigoArea: string | null; codigoCargo: string | null },
        atual: PeriodoArea | null,
    ): Promise<{ area: Area; cargo: Cargo }> {
        if (!entrada.codigoArea) throw new ErroValidacao(M.AREA_OBRIGATORIA, "AREA_OBRIGATORIA");
        if (!entrada.codigoCargo) throw new ErroValidacao(M.CARGO_OBRIGATORIO, "CARGO_OBRIGATORIO");
        const area =
            atual && entrada.codigoArea === atual.area.codigo
                ? atual.area
                : await this.factory.criarAreaRepository().buscarPorCodigo(entrada.codigoArea);
        if (!area || (!area.ativa && area.codigo !== atual?.area.codigo)) throw new ErroValidacao(M.AREA_INVALIDA, "AREA_INVALIDA");
        const cargo =
            atual?.cargo && entrada.codigoCargo === atual.cargo.codigo
                ? atual.cargo
                : await this.factory.criarCargoRepository().buscarPorCodigo(entrada.codigoCargo);
        if (!cargo || (!cargo.ativo && cargo.codigo !== atual?.cargo?.codigo)) throw new ErroValidacao(M.CARGO_INVALIDO, "CARGO_INVALIDO");
        return { area, cargo };
    }

    /** O aberto da pessoa; com mais de um (dado antigo), o de cargo mais alto (menor posição). */
    private async abertoDe(codigoUsuario: string): Promise<PeriodoArea | null> {
        const abertos = await this.factory.criarPeriodoAreaRepository().listarAbertosDe([codigoUsuario]);
        return [...abertos].sort((a, b) => (a.cargo?.posicao ?? Infinity) - (b.cargo?.posicao ?? Infinity))[0] ?? null;
    }

    /**
     * Sessão 31a: o cargo do presidente (posição 1) nunca fica vago. Tirar o cargo do último presidente = 400
     * PRESIDENTE_VAGO; antes, dá-se o cargo a outra pessoa.
     */
    private async exigirPresidenteNaoVago(anterior: PeriodoArea): Promise<void> {
        if (!anterior.cargo) return;
        const cargo = await this.factory.criarCargoRepository().buscarPorCodigo(anterior.cargo.codigo);
        if (!cargo?.ehPresidente()) return;
        const areas = await this.factory.criarAreaRepository().listar();
        const periodos = await this.factory.criarPeriodoAreaRepository().listarDasAreas(areas.map((a) => a.codigo));
        const outros = periodos.filter((p) => p.aberto && p.cargo?.codigo === cargo.codigo && p.codigo !== anterior.codigo);
        if (outros.length === 0) throw new ErroValidacao(MENSAGENS_DE_ERRO.HIERARQUIA.PRESIDENTE_VAGO, "PRESIDENTE_VAGO");
    }

    private async pessoa(codigoUsuario: string): Promise<Usuario> {
        const pessoa = await this.factory.criarUsuarioRepository().buscarPorCodigo(codigoUsuario);
        if (!pessoa) throw new ErroNaoEncontrado(MENSAGENS_DE_ERRO.USUARIO.NAO_ENCONTRADO);
        return pessoa;
    }
}

function texto(valor: unknown): string | null {
    return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}
