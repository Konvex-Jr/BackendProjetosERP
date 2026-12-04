import { EmailSaida } from "../../domain/interfaces/EnvioEmailInterface";
import { escapar, moldura } from "../auth/textosEmail";

/** Endereço do sistema (`APP_URL` sem barra final). */
export const baseApp = () => (process.env.APP_URL || "http://localhost:5173").replace(/\/+$/, "");

function email(assunto: string, paragrafos: string[], botao: { texto: string; link: string }): Omit<EmailSaida, "para"> {
    return {
        assunto,
        texto: `${paragrafos.join("\n\n")}\n\n${botao.texto}: ${botao.link}`,
        html: moldura(escapar(assunto), paragrafos.map(escapar), botao),
    };
}

export const emailParaPresidente = (projeto: string, codigoLote: string) =>
    email(
        `Certificados para assinar: ${projeto}`,
        [`O projeto ${projeto} foi concluído e os certificados da equipe aguardam a sua assinatura.`],
        { texto: "Abrir os certificados", link: `${baseApp()}/#/certificados/${codigoLote}` },
    );

export const emailParaOrientador = (orientador: string, projeto: string, presidente: string, token: string) =>
    email(
        `Certificados da Konvex Jr para assinar: ${projeto}`,
        [
            `Olá, ${orientador}.`,
            `${presidente}, presidente da Konvex Jr, assinou os certificados do projeto ${projeto}. Falta a sua assinatura como professor orientador.`,
            "No link abaixo você confere os certificados e recebe um código neste e-mail para assinar. O link vale por 30 dias e só pode ser usado uma vez.",
        ],
        { texto: "Conferir e assinar", link: `${baseApp()}/#/assinar/${token}` },
    );

export const emailCodigo = (codigo: string, projeto: string): Omit<EmailSaida, "para"> => {
    const assunto = `Código para assinar os certificados: ${codigo}`;
    const texto = `O seu código para assinar os certificados do projeto ${projeto} é ${codigo}. Ele vale por 10 minutos e só pode ser usado uma vez. Se não foi você que pediu, ignore este e-mail.`;
    return { assunto, texto, html: moldura(escapar(assunto), [escapar(texto)]) };
};

export const emailDisponivel = (pessoa: string, projeto: string) =>
    email(
        `Seu certificado está disponível: ${projeto}`,
        [`Olá, ${pessoa}.`, `O certificado do projeto ${projeto} foi assinado pelo presidente e pelo professor orientador.`],
        { texto: "Baixar o certificado", link: `${baseApp()}/#/perfil` },
    );
