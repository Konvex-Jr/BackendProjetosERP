import { config } from "dotenv";
import { stringConexao } from "./infra/database/stringConexao";
import PgConexao from "./infra/database/PgConexao";
import ExpressHttp from "./infra/http/ExpressHttp";
import Router from "./infra/http/Router";
import DatabaseRepositoryFactory from "./infra/repository/DatabaseRepositoryFactory";
import ExpressAuth from "./infra/http/middleware/AuthExpress";
import { iniciarAgendador } from "./shared/agendador";
import LixeiraTarefas from "./useCases/tarefas/LixeiraTarefas";
import EnviarEmailsPendentes from "./useCases/avisos/EnviarEmailsPendentes";
import EnfileirarPrazos from "./useCases/avisos/EnfileirarPrazos";
import { diaNoFuso } from "./shared/datas";

// Ponto de entrada da API em produção e no desenvolvimento. As migrações não rodam aqui:
// o Dockerfile executa scripts/migrar.js antes deste arquivo.
config();

// Montagem das camadas, de dentro para fora: banco -> repositórios -> autenticação -> HTTP -> rotas.
// Os testes montam a mesma coisa com MemoryRepositoryFactory (ver test/http/servidorTeste.ts).
const connection = PgConexao.criar(stringConexao());
const repositoryFactory = new DatabaseRepositoryFactory(connection);
const auth = new ExpressAuth(repositoryFactory);
const http = new ExpressHttp(auth);
const router = new Router(http, repositoryFactory);

router.init();
http.listen(Number(process.env.PORT ?? 5001));
console.log(`API disponível na porta ${process.env.PORT ?? 5001}`);

// Rotinas (sessões 32b e 32c): fila de e-mails a cada minuto; às 7h de São Paulo, prazos, lixeira (apaga de vez as
// tarefas há mais de 7 dias nela) e limpeza dos e-mails. AGENDADOR=desligado desliga.
if (process.env.AGENDADOR !== "desligado") {
    const appUrl = process.env.APP_URL || "http://localhost:5173";
    iniciarAgendador(
        [
            {
                nome: "emails",
                aCada: 60_000,
                executar: async (agora) => void (await new EnviarEmailsPendentes(repositoryFactory, appUrl).processar(agora)),
            },
            {
                nome: "prazos",
                diariaAs: 7,
                executar: async (agora) => void (await new EnfileirarPrazos(repositoryFactory).executar(diaNoFuso(agora))),
            },
            {
                nome: "lixeira",
                diariaAs: 7,
                executar: async (agora) => {
                    const { apagadas, falhas } = await new LixeiraTarefas(repositoryFactory).purgar(agora);
                    if (apagadas || falhas) console.log(`Lixeira: ${apagadas} tarefa(s) apagada(s) de vez, ${falhas} falha(s).`);
                },
            },
            {
                nome: "limpeza-emails",
                diariaAs: 7,
                executar: async (agora) => void (await new EnviarEmailsPendentes(repositoryFactory, appUrl).limpar(agora)),
            },
        ],
        { rotinas: repositoryFactory.criarRotinaExecucaoRepository() },
    );
}
