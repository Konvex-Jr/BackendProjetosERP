import { cargoExibido } from "../../shared/seguranca/permissoesEfetivas";
import PeriodoArea from "../../domain/entity/PeriodoArea";
import Usuario, { AreaAtual, CargoAtual } from "../../domain/entity/Usuario";
import { STATUS_NA_EJ } from "../../domain/enum/StatusPessoa";
import RepositoryFactoryInterface from "../../domain/interfaces/RepositoryFactoryInterface";

export type { AreaAtual, CargoAtual };

/**
 * Devolve as pessoas com `areaAtual` e `cargoAtual` = o período aberto (sessão 37: um por pessoa), numa consulta
 * só para a lista toda. Só quem está na EJ (STATUS_NA_EJ) tem área atual: período aberto de quem saiu é dado
 * incoerente e não conta (spec 23, seção 5.2). Com mais de um aberto (dado antigo), vale o de cargo mais alto.
 */
export async function preencherAreasAtuais(factory: RepositoryFactoryInterface, usuarios: Usuario[]): Promise<Usuario[]> {
    const naEj = usuarios.filter((u) => STATUS_NA_EJ.includes(u.status)).map((u) => u.codigo);
    const abertos = naEj.length ? await factory.criarPeriodoAreaRepository().listarAbertosDe(naEj) : [];
    const todasAreas = naEj.length ? await factory.criarAreaRepository().listar() : [];

    const porPessoa = new Map<string, PeriodoArea[]>();
    for (const p of abertos) porPessoa.set(p.codigoUsuario, [...(porPessoa.get(p.codigoUsuario) ?? []), p]);

    return usuarios.map((u) => {
        if (!STATUS_NA_EJ.includes(u.status)) return u.copiar({ areaAtual: null, cargoAtual: null, cargoExibido: null });
        const dela = porPessoa.get(u.codigo) ?? [];
        const atual = [...dela].sort((a, b) => (a.cargo?.posicao ?? Infinity) - (b.cargo?.posicao ?? Infinity))[0];
        return u.copiar({
            areaAtual: atual ? { codigo: atual.area.codigo, nome: atual.area.nome } : null,
            cargoAtual: atual?.cargo ? { codigo: atual.cargo.codigo, nome: atual.cargo.nome, posicao: atual.cargo.posicao } : null,
            cargoExibido: cargoExibido(dela, todasAreas),
        });
    });
}

/** Uma pessoa só (rotas que devolvem a pessoa). */
export async function comAreasAtuais(factory: RepositoryFactoryInterface, usuario: Usuario): Promise<Usuario> {
    return (await preencherAreasAtuais(factory, [usuario]))[0];
}
