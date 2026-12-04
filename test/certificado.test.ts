import { montarCertificado } from "../source/domain/service/certificado";
import Projeto from "../source/domain/entity/Projeto";
import Participacao from "../source/domain/entity/Participacao";
import Tarefa from "../source/domain/entity/Tarefa";
import Usuario from "../source/domain/entity/Usuario";
import SenioridadeUsuario from "../source/domain/entity/SenioridadeUsuario";
import ClasseProjeto from "../source/domain/entity/ClasseProjeto";
import StatusProjeto from "../source/domain/enum/StatusProjeto";
import StatusTarefa from "../source/domain/enum/StatusTarefa";

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const sen = new SenioridadeUsuario("pleno", "Pleno", 75);
const ana = new Usuario("Ana Souza", "ana@x.com", true, "h", sen, "usr-ana");
const bia = new Usuario("Bia", "bia@x.com", true, "h", sen, "usr-bia");

function projeto(participacoes: Participacao[]) {
    return new Projeto("Site da Padaria", "d", dia("2026-03-01"), dia("2026-04-30"), StatusProjeto.CONCLUIDO, participacoes, "p1", {
        classe: new ClasseProjeto("c1", "Landing page"),
    });
}
const normal = () =>
    projeto([new Participacao(ana, { dataEntrada: dia("2026-03-01") }), new Participacao(bia, { dataEntrada: dia("2026-03-01") })]);

function tarefa(p: Projeto, titulo: string, quem: Usuario[], horas: number | null, status = StatusTarefa.CONCLUIDA) {
    const concluida = status === StatusTarefa.CONCLUIDA ? dia("2026-04-10") : null;
    return new Tarefa(p, titulo, dia("2026-03-05"), dia("2026-04-20"), status, null, concluida, [], quem, [], undefined, null, null, null, {
        horasEstimadas: horas,
    });
}

describe("montarCertificado", () => {
    test("quem nunca esteve na equipe: null", () => {
        expect(montarCertificado(projeto([new Participacao(bia, { dataEntrada: dia("2026-03-01") })]), [], "usr-ana")).toBeNull();
    });

    test("período limitado ao início e ao fim do projeto", () => {
        const p = projeto([new Participacao(ana, { dataEntrada: dia("2026-02-10"), dataSaida: dia("2026-05-20") })]);
        const d = montarCertificado(p, [], "usr-ana")!;
        expect(d).toMatchObject({ codigoProjeto: "p1", projeto: "Site da Padaria", classe: "Landing page", pessoa: "Ana Souza" });
        expect(d.inicio).toBe("2026-03-01");
        expect(d.fim).toBe("2026-04-30");
    });

    test("saiu e voltou: menor entrada; saída em aberto = fim do projeto", () => {
        const p = projeto([
            new Participacao(ana, { dataEntrada: dia("2026-03-01"), dataSaida: dia("2026-03-10") }),
            new Participacao(ana, { dataEntrada: dia("2026-04-01") }),
        ]);
        const d = montarCertificado(p, [], "usr-ana")!;
        expect([d.inicio, d.fim]).toEqual(["2026-03-01", "2026-04-30"]);
    });

    test("projeto concluído antes do prazo: fim não passa de hoje", () => {
        const p = projeto([new Participacao(ana, { dataEntrada: dia("2026-03-01") })]);
        const d = montarCertificado(p, [], "usr-ana", dia("2026-04-10"))!;
        expect([d.inicio, d.fim]).toEqual(["2026-03-01", "2026-04-10"]);
    });

    test("concluído antes do prazo: fim = última conclusão de tarefa do projeto, igual em qualquer dia", () => {
        const p = normal();
        const tarefas = [tarefa(p, "Layout", [bia], 2)];
        const cedo = montarCertificado(p, tarefas, "usr-ana", dia("2026-04-20"))!;
        const tarde = montarCertificado(p, tarefas, "usr-ana", dia("2026-12-01"))!;
        expect(cedo.fim).toBe("2026-04-10");
        expect(tarde.fim).toBe("2026-04-10");
    });

    test("ex-membro: maior saída", () => {
        const p = projeto([
            new Participacao(ana, { dataEntrada: dia("2026-03-05"), dataSaida: dia("2026-03-10") }),
            new Participacao(ana, { dataEntrada: dia("2026-03-20"), dataSaida: dia("2026-04-02") }),
        ]);
        const d = montarCertificado(p, [], "usr-ana")!;
        expect([d.inicio, d.fim]).toEqual(["2026-03-05", "2026-04-02"]);
    });

    test("horas só das concluídas da pessoa; sem horas conta 0 e é contada", () => {
        const p = normal();
        const tarefas = [
            tarefa(p, "Layout", [ana, bia], 1.5),
            tarefa(p, "Textos", [ana], 2),
            tarefa(p, "Reunião", [ana], null),
            tarefa(p, "Aberta", [ana], 10, StatusTarefa.PENDENTE),
            tarefa(p, "Da Bia", [bia], 7),
        ];
        const d = montarCertificado(p, tarefas, "usr-ana")!;
        expect(d.horas).toBe(3.5);
        expect(d.tarefasConcluidas).toBe(3);
        expect(d.tarefasSemHoras).toBe(1);
    });

    test("uma casa decimal: 0,1 + 0,2 = 0,3", () => {
        const p = normal();
        expect(montarCertificado(p, [tarefa(p, "A", [ana], 0.1), tarefa(p, "B", [ana], 0.2)], "usr-ana")!.horas).toBe(0.3);
    });

    test("destaques: até 5, mais horas primeiro, empate pelo título, sem horas no fim", () => {
        const p = normal();
        const tarefas = [
            tarefa(p, "Sem horas", [ana], null),
            tarefa(p, "Beta", [ana], 3),
            tarefa(p, "Alfa", [ana], 3),
            tarefa(p, "Grande", [ana], 8),
            tarefa(p, "Pequena", [ana], 1),
            tarefa(p, "Média", [ana], 2),
            tarefa(p, "Mínima", [ana], 0.5),
        ];
        expect(montarCertificado(p, tarefas, "usr-ana")!.destaques).toEqual(["Grande", "Alfa", "Beta", "Média", "Pequena"]);
    });
});
