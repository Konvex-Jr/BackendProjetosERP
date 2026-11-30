import { emailAviso } from "../source/useCases/avisos/textosAviso";
import { TipoEmail } from "../source/domain/interfaces/EmailPendenteRepositoryInterface";

const base = {
    nomeAutor: "Bia",
    titulo: "Relatório",
    projeto: "Site",
    prazo: new Date("2026-12-01T00:00:00.000Z"),
    codigoTarefa: "abc-123",
    codigoProjeto: "prj-9",
    appUrl: "https://erp.konvexjr.com.br",
};

describe("textos dos e-mails de aviso", () => {
    const casos: [TipoEmail, string][] = [
        ["tarefa_recebida", "Nova tarefa para você: Relatório"],
        ["tarefa_para_aprovar", "Tarefa para aprovar: Relatório"],
        ["tarefa_aprovada", "Tarefa aprovada: Relatório"],
        ["tarefa_devolvida", "Tarefa devolvida: Relatório"],
        ["tarefa_vence_amanha", "Vence amanhã: Relatório"],
        ["tarefa_atrasou", "Tarefa atrasada: Relatório"],
    ];
    it.each(casos)("assunto de %s", (tipo, assunto) => {
        const e = emailAviso(tipo, base);
        expect(e.assunto).toBe(assunto);
        expect(`${e.assunto}${e.texto}${e.html}`).not.toContain("·");
    });

    it("frases com e sem autor", () => {
        expect(emailAviso("tarefa_recebida", base).texto).toContain("Bia passou a tarefa para você.");
        expect(emailAviso("tarefa_recebida", { ...base, nomeAutor: null }).texto).toContain("Você recebeu uma tarefa.");
        expect(emailAviso("tarefa_para_aprovar", { ...base, nomeAutor: null }).texto).toContain("Uma tarefa espera a sua aprovação.");
        expect(emailAviso("tarefa_vence_amanha", base).texto).toContain("O prazo desta tarefa é amanhã.");
        expect(emailAviso("tarefa_atrasou", base).texto).toContain("O prazo desta tarefa venceu ontem.");
    });

    it("prazo em dd/mm/aaaa sem voltar um dia", () => {
        expect(emailAviso("tarefa_recebida", base).texto).toContain("Prazo: 01/12/2026");
        expect(emailAviso("tarefa_recebida", base).html).toContain("Prazo: 01/12/2026");
    });

    it("escapa título, autor e projeto no HTML", () => {
        const e = emailAviso("tarefa_recebida", { ...base, titulo: "<script>x</script>", nomeAutor: "<b>Bia", projeto: "A&B" });
        expect(e.html).not.toContain("<script>");
        expect(e.html).not.toContain("<b>Bia");
        expect(e.html).toContain("&lt;script&gt;");
        expect(e.html).toContain("A&amp;B");
    });

    it("link exato, sem barra dupla", () => {
        const link = "https://erp.konvexjr.com.br/#/tarefas?tarefa=abc-123&projeto=prj-9";
        expect(emailAviso("tarefa_recebida", base).texto).toContain(link);
        // No HTML, o "&" do atributo vem escapado (o navegador lê "&amp;" como "&").
        expect(emailAviso("tarefa_recebida", base).html).toContain(`href="${link.replace("&", "&amp;")}"`);
        expect(emailAviso("tarefa_recebida", { ...base, appUrl: "https://erp.konvexjr.com.br/" }).texto).toContain(link);
    });

    it("link de quem aprova leva o projeto (a tarefa é de outra pessoa)", () => {
        const e = emailAviso("tarefa_para_aprovar", base);
        expect(e.texto).toContain("/#/tarefas?tarefa=abc-123&projeto=prj-9");
        expect(e.html).toContain('href="https://erp.konvexjr.com.br/#/tarefas?tarefa=abc-123&amp;projeto=prj-9"');
    });

    it("rodapé e botão", () => {
        const e = emailAviso("tarefa_aprovada", base);
        expect(e.html).toContain("Abrir tarefa");
        expect(e.texto).toContain("Você pode desligar estes e-mails em Meu perfil.");
    });
});
