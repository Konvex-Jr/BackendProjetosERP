import { TipoEmail } from "../../domain/interfaces/EmailPendenteRepositoryInterface";
import { EmailSaida } from "../../domain/interfaces/EnvioEmailInterface";
import { escapar, moldura } from "../auth/textosEmail";

export interface DadosAviso {
    nomeAutor: string | null;
    titulo: string;
    projeto: string;
    /** Dia do prazo: meia-noite UTC (data sem hora no sistema todo). */
    prazo: Date;
    codigoTarefa: string;
    /** Vai no link: a tela Tarefas procura a tarefa no projeto (quem aprova não é responsável dela). */
    codigoProjeto: string;
    appUrl: string;
}

const ASSUNTOS: Record<TipoEmail, string> = {
    tarefa_recebida: "Nova tarefa para você",
    tarefa_para_aprovar: "Tarefa para aprovar",
    tarefa_aprovada: "Tarefa aprovada",
    tarefa_devolvida: "Tarefa devolvida",
    tarefa_vence_amanha: "Vence amanhã",
    tarefa_atrasou: "Tarefa atrasada",
};

function frase(tipo: TipoEmail, autor: string | null): string {
    switch (tipo) {
        case "tarefa_recebida":
            return autor ? `${autor} passou a tarefa para você.` : "Você recebeu uma tarefa.";
        case "tarefa_para_aprovar":
            return autor ? `${autor} pediu a sua aprovação.` : "Uma tarefa espera a sua aprovação.";
        case "tarefa_aprovada":
            return autor ? `${autor} aprovou a tarefa.` : "A tarefa foi aprovada.";
        case "tarefa_devolvida":
            return autor ? `${autor} devolveu a tarefa.` : "A tarefa foi devolvida.";
        case "tarefa_vence_amanha":
            return "O prazo desta tarefa é amanhã.";
        case "tarefa_atrasou":
            return "O prazo desta tarefa venceu ontem.";
    }
}

/** Prazo é dia sem horário (meia-noite UTC): lê pelo UTC, senão voltaria um dia no fuso de São Paulo. */
function formatarDia(dia: Date): string {
    const d = String(dia.getUTCDate()).padStart(2, "0");
    const m = String(dia.getUTCMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${dia.getUTCFullYear()}`;
}

export function emailAviso(tipo: TipoEmail, d: DadosAviso): Omit<EmailSaida, "para"> {
    const assunto = `${ASSUNTOS[tipo]}: ${d.titulo}`;
    const link = `${d.appUrl.replace(/\/+$/, "")}/#/tarefas?tarefa=${d.codigoTarefa}&projeto=${d.codigoProjeto}`;
    const dia = formatarDia(d.prazo);
    const f = frase(tipo, d.nomeAutor);
    const rodape = "Você pode desligar estes e-mails em Meu perfil.";
    return {
        assunto,
        texto: `${f}\n\nTarefa: ${d.titulo}\nProjeto: ${d.projeto}\nPrazo: ${dia}\n\nAbrir tarefa: ${link}\n\n${rodape}`,
        html: moldura(
            escapar(assunto),
            [
                escapar(f),
                `<strong>${escapar(d.titulo)}</strong>`,
                `Projeto: ${escapar(d.projeto)}`,
                `Prazo: ${dia}`,
                `<span style="font-size:12px;color:#5b6b82">${rodape}</span>`,
            ],
            { texto: "Abrir tarefa", link },
        ),
    };
}
