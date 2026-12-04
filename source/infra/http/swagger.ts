const codigo = {
    name: "codigo",
    in: "path",
    required: true,
    schema: { type: "string" },
};

const jsonBody = (schema: object) => ({
    required: true,
    content: { "application/json": { schema } },
});

/** Upload de anexo (sessão 12c): bytes no corpo, nome em X-Nome-Arquivo (encodeURIComponent). */
const corpoArquivo = {
    required: true,
    content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
};
const nomeArquivo = {
    name: "X-Nome-Arquivo",
    in: "header",
    required: true,
    description: "Nome do arquivo com extensão, codificado com encodeURIComponent. Até 20 MB; tipos em GET /anexos/regras.",
    schema: { type: "string" },
};

/** Período da ocupação (sessão 32b): sem limite de tamanho; sem os dois = semana de hoje (segunda a domingo). */
const PERIODO_OCUPACAO = [
    { name: "de", in: "query", schema: { type: "string", format: "date" }, description: "AAAA-MM-DD, início (inclusive)." },
    { name: "ate", in: "query", schema: { type: "string", format: "date" }, description: "AAAA-MM-DD, fim (inclusive)." },
];

const CLASSE_RELATORIO = {
    name: "classe",
    in: "query",
    schema: { type: "string" },
    description:
        "Código da classe de projeto (sessão 35b); conta só os projetos dessa classe. Classe que não existe = 400 CLASSE_INVALIDA.",
};

const operation = (tags: string[], summary: string, options: Record<string, any> = {}) => ({
    tags,
    summary,
    responses: {
        "200": { description: "Operação realizada com sucesso." },
        "401": { description: "Token inválido ou expirado." },
        "403": { description: "Sem permissão para esta ação." },
        "422": { description: "Erro de validação ou regra de negócio." },
    },
    ...options,
});

const CORPO_BIBLIOTECA_PUT = {
    type: "object",
    description: "Campo ausente mantém o valor atual; codigoProjeto null tira o projeto.",
    properties: {
        titulo: { type: "string", maxLength: 160 },
        conteudo: { type: "string", description: "Markdown simples, até 50 mil caracteres." },
        links: {
            oneOf: [{ type: "array", items: { type: "string", format: "uri" }, maxItems: 10 }, { type: "string" }],
            description: "Array ou texto separado por vírgulas; só http(s).",
        },
        tags: {
            oneOf: [{ type: "array", items: { type: "string" }, maxItems: 10 }, { type: "string" }],
            description: "Array ou texto separado por vírgulas; normalizadas (minúsculas, sem #, sem repetição).",
        },
        codigoProjeto: { type: "string", nullable: true, description: "Membro: só projeto de que participa ou participou." },
        sigilo: {
            type: "string",
            enum: ["todos", "gestao", "projeto", "diretoria"],
            default: "todos",
            description: "gestao só com biblioteca.gerir; projeto exige projeto; diretoria (contratos, 31b) só com clientes.ver.",
        },
    },
};

const CORPO_BIBLIOTECA = { ...CORPO_BIBLIOTECA_PUT, required: ["titulo"], description: "Só o título é obrigatório." };

const CORPO_CAPACITACAO = {
    type: "object",
    required: ["titulo", "data", "hora", "codigoInstrutor", "vagas", "tipo", "sala"],
    properties: {
        titulo: { type: "string", maxLength: 200 },
        descricao: { type: "string", description: "Markdown simples, até 10 mil caracteres." },
        data: { type: "string", format: "date" },
        hora: { type: "string", example: "18:30", description: "Hora de São Paulo." },
        duracaoHoras: { type: "number", minimum: 0.5, maximum: 24, example: 1.5 },
        codigoInstrutor: { type: "string" },
        vagas: { type: "integer", minimum: 1, maximum: 500 },
        tipo: { type: "string", enum: ["computacao", "eletrica", "mecanica"] },
        sala: { type: "string", maxLength: 60 },
    },
};

const swaggerSpecification = {
    openapi: "3.0.3",
    info: {
        title: "Konvex Gestão de Projetos API",
        version: "1.0.0",
        description: "API de usuários, projetos, tarefas, capacitações e Biblioteca.",
    },
    servers: [{ url: process.env.SWAGGER_SERVER_URL ?? `http://localhost:${process.env.PORT ?? 5001}`, description: "Servidor da API" }],
    components: {
        securitySchemes: {
            AccessToken: {
                type: "apiKey",
                in: "header",
                name: "access-token",
                description: "Token JWT retornado pelo endpoint /auth/login. Informe o token sem o prefixo Bearer.",
            },
        },
        schemas: {
            Erro: { type: "object", properties: { message: { type: "string" } } },
            ProjetoInput: {
                type: "object",
                required: ["nome", "descricao", "dataInicio", "dataFim"],
                properties: {
                    nome: { type: "string" },
                    descricao: { type: "string" },
                    dataInicio: { type: "string", format: "date-time" },
                    dataFim: { type: "string", format: "date-time" },
                    codigosMembros: { type: "array", items: { type: "string" } },
                    codigoClasse: {
                        type: "string",
                        description:
                            "Classe do projeto (GET /classes-projeto). Obrigatória ao criar; na edição, conferida só se mudar (31b).",
                    },
                    codigoArea: { type: "string", description: "Obrigatória no interno e, desde a 31b, no de cliente ao criar." },
                    clientes: {
                        type: "array",
                        maxItems: 10,
                        description: "Só com clientes.ver (senão 403). Ausente = não altera.",
                        items: {
                            type: "object",
                            required: ["nome"],
                            properties: {
                                nome: { type: "string" },
                                empresa: { type: "string", nullable: true },
                                telefone: { type: "string", nullable: true, description: "10 a 13 dígitos" },
                                email: { type: "string", nullable: true },
                            },
                        },
                    },
                },
            },
            TarefaInput: {
                type: "object",
                description: "Toda tarefa tem projeto (sessão 23b): sem codigoProjeto, 400 PROJETO_OBRIGATORIO. `categoria` é ignorada.",
                required: ["codigoProjeto", "titulo", "dataInicio", "dataFim"],
                properties: {
                    codigoProjeto: { type: "string" },
                    titulo: { type: "string" },
                    dataInicio: { type: "string", format: "date-time" },
                    dataFim: { type: "string", format: "date-time" },
                    descricao: { type: "string", nullable: true },
                    codigosResponsaveis: { type: "array", items: { type: "string" } },
                    dependeDe: {
                        type: "array",
                        items: { type: "string" },
                        description:
                            "Predecessoras (sessão 33a), tarefas do mesmo projeto e sem ciclo. Ao editar, ausente mantém; lista vazia ou null limpa. Sem `dependeDe`, o campo antigo `codigoDependencia` em texto vira lista de um; null ou ausente mantém. `prioridade` saiu e é ignorada.",
                    },
                    codigoFase: {
                        type: "string",
                        nullable: true,
                        description:
                            "Fase do cronograma do projeto (sessão 33a). Fase de outro projeto = 400 FASE_INVALIDA; no projeto geral = 400 PROJETO_GERAL_FIXO.",
                    },
                    prontoQuando: { type: "string", nullable: true, maxLength: 300 },
                    horasEstimadas: { type: "number", nullable: true, minimum: 0.1, maximum: 9999.9, description: "Uma casa decimal." },
                    codigoColuna: {
                        type: "string",
                        nullable: true,
                        description:
                            "Coluna do quadro do projeto. Ao criar, o padrão é a de entrada; ao editar, vale mais que `status`. A resposta traz `coluna` ({ codigo, nome, cor, papel }).",
                    },
                    checklist: {
                        type: "array",
                        items: {
                            type: "object",
                            required: ["texto", "feito"],
                            properties: {
                                codigo: { type: "string", format: "uuid" },
                                texto: { type: "string", maxLength: 300 },
                                feito: {
                                    type: "boolean",
                                    description: "Só vale ao criar; ao editar, o feito de item que já existe vem do banco.",
                                },
                                codigoResponsavel: {
                                    type: "string",
                                    format: "uuid",
                                    nullable: true,
                                    description: "Um dos responsáveis da tarefa (400 RESPONSAVEL_ITEM_FORA_DA_TAREFA).",
                                },
                            },
                        },
                    },
                },
            },
        },
        parameters: { codigo },
    },
    security: [{ AccessToken: [] }],
    paths: {
        "/": {
            get: operation(["Sistema"], "Verificar se a API está ativa", {
                security: [],
            }),
        },
        "/auth/login": {
            post: operation(["Autenticação"], "Autenticar usuário (5 erros em 15 min pelo mesmo e-mail e IP dão 429)", {
                security: [],
                requestBody: jsonBody({
                    type: "object",
                    required: ["email", "senha"],
                    properties: {
                        email: { type: "string", format: "email" },
                        senha: { type: "string" },
                        manterConectado: { type: "boolean", description: "Grava o cookie HttpOnly konvex_lembrar (15 dias)" },
                    },
                }),
            }),
        },
        "/usuarios": {
            get: operation(["Usuários"], "Listar usuários"),
            post: operation(
                ["Usuários"],
                "Cadastrar usuário sem senha (somente diretor/gerente); envia o convite por e-mail e devolve conviteEnviado",
                {
                    requestBody: jsonBody({
                        type: "object",
                        required: ["nome", "email"],
                        properties: {
                            nome: { type: "string" },
                            email: { type: "string", format: "email" },
                            senioridade: { type: "object", nullable: true },
                            status: { type: "string", enum: ["ativo", "trainee"], description: "Status inicial (padrão ativo)" },
                            curso: {
                                type: "string",
                                enum: [
                                    "Análise e Desenvolvimento de Sistemas",
                                    "Ciência da Computação",
                                    "Engenharia Elétrica",
                                    "Engenharia Mecânica",
                                ],
                                description: "Obrigatório na criação (400 CURSO_OBRIGATORIO / CURSO_INVALIDO)",
                            },
                            telefone: {
                                type: "string",
                                example: "(11) 99999-9999",
                                description: "10 ou 11 dígitos (400 TELEFONE_INVALIDO)",
                            },
                            emailPessoal: { type: "string", format: "email", maxLength: 254, description: "400 EMAIL_PESSOAL_INVALIDO" },
                        },
                    }),
                },
            ),
        },
        "/senioridades": {
            get: operation(["Usuários"], "Listar senioridades e valores-hora"),
        },
        "/usuarios/{codigo}": {
            put: operation(["Usuários"], "Editar usuário", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                requestBody: jsonBody({
                    type: "object",
                    required: ["nome", "email"],
                    properties: {
                        nome: { type: "string" },
                        email: { type: "string", format: "email" },
                        senioridade: { type: "object", nullable: true },
                        curso: {
                            type: "string",
                            enum: [
                                "Análise e Desenvolvimento de Sistemas",
                                "Ciência da Computação",
                                "Engenharia Elétrica",
                                "Engenharia Mecânica",
                            ],
                            description: "Conferido só quando muda",
                        },
                        telefone: { type: "string", description: "10 ou 11 dígitos; conferido só quando muda" },
                        emailPessoal: { type: "string", format: "email", maxLength: 254, nullable: true },
                        fimTrainee: {
                            type: "string",
                            format: "date",
                            nullable: true,
                            description: "Só a gestão; não antes da entrada nem no futuro (a troca Trainee para Ativo grava hoje)",
                        },
                    },
                }),
            }),
            delete: operation(["Usuários"], "Inativar usuário (motivo da saída obrigatório; ninguém é excluído)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                requestBody: jsonBody({
                    type: "object",
                    required: ["motivoSaida"],
                    properties: {
                        motivoSaida: { type: "string", maxLength: 500, description: "400 MOTIVO_SAIDA_OBRIGATORIO / MOTIVO_SAIDA_LONGO" },
                        dataSaida: { type: "string", format: "date" },
                    },
                }),
            }),
        },
        "/projetos": {
            get: operation(
                ["Projetos"],
                "Listar todos os projetos (sessão 27a): completo (com `tarefas`) para a equipe (atual ou antiga) e quem abre pelo cargo (projetos.abrirTodos, ou projetos.abrirDaArea na área do cargo; sessão 31a); para os demais, cartão { codigo, nome, tipo, area, status, lider, geralDaArea, membros, progresso, classe, cartao: true }. `clientes` traz nome e empresa; telefone e e-mail só com clientes.ver (31b). Filtros de pessoa e responsável descartam os cartões; busca no cartão só pelo nome",
                {
                    parameters: [{ name: "codigoUsuario", in: "query", schema: { type: "string" } }],
                },
            ),
            post: operation(["Projetos"], "Criar projeto", {
                requestBody: jsonBody({ $ref: "#/components/schemas/ProjetoInput" }),
            }),
        },
        "/projetos/{codigo}": {
            put: operation(["Projetos"], "Editar projeto", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                requestBody: jsonBody({ $ref: "#/components/schemas/ProjetoInput" }),
            }),
            delete: operation(["Projetos"], "Excluir projeto", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
            }),
        },
        "/projetos/{codigo}/status": {
            patch: operation(["Projetos"], "Alternar status do projeto", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
            }),
        },
        "/tarefas": {
            get: operation(
                ["Tarefas"],
                "Listar tarefas (membro: dos projetos de que participa ou participou, do geral da área e as em que é responsável)",
                {
                    parameters: [
                        { name: "codigoProjeto", in: "query", schema: { type: "string" } },
                        {
                            name: "arquivadas",
                            in: "query",
                            schema: { type: "string", enum: ["incluir"] },
                            description: "Sessão 32b: sem ele, concluídas há mais de 14 dias não vêm.",
                        },
                        { name: "codigoResponsavel", in: "query", schema: { type: "string" } },
                        {
                            name: "minhas",
                            in: "query",
                            schema: { type: "boolean" },
                            description: "Só as tarefas em que eu sou responsável.",
                        },
                        { name: "status", in: "query", schema: { type: "string", enum: ["pendente", "andamento", "concluida"] } },
                    ],
                },
            ),
            post: operation(["Tarefas"], "Criar tarefa.", {
                requestBody: jsonBody({ $ref: "#/components/schemas/TarefaInput" }),
            }),
        },
        "/tarefas/{codigo}": {
            put: operation(["Tarefas"], "Editar tarefa.", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                requestBody: jsonBody({ $ref: "#/components/schemas/TarefaInput" }),
            }),
            delete: operation(
                ["Tarefas"],
                "Mandar a tarefa para a lixeira por 7 dias (409 TAREFA_CONCLUIDA_NAO_EXCLUI); devolve { ok, ate }",
                {
                    parameters: [{ $ref: "#/components/parameters/codigo" }],
                },
            ),
        },
        "/tarefas/{codigo}/status": {
            patch: operation(
                ["Tarefas"],
                "Alterar status da tarefa. statusEsperado (opcional, sessão 32c): se a tarefa não estiver nele, 409 TAREFA_MUDOU (o painel do sininho manda analise ao aprovar)",
                {
                    parameters: [{ $ref: "#/components/parameters/codigo" }],
                    requestBody: jsonBody({
                        type: "object",
                        required: ["status"],
                        properties: {
                            status: { type: "string", enum: ["pendente", "andamento", "analise", "concluida"] },
                            statusEsperado: { type: "string", enum: ["pendente", "andamento", "analise", "concluida"] },
                        },
                    }),
                },
            ),
        },
        "/tarefas/{codigo}/coluna": {
            patch: operation(
                ["Tarefas"],
                "Mover a tarefa para uma coluna do quadro do projeto (mesma permissão do status; o status vem do papel da coluna; 400 COLUNA_DE_OUTRO_PROJETO)",
                {
                    parameters: [{ $ref: "#/components/parameters/codigo" }],
                    requestBody: jsonBody({
                        type: "object",
                        required: ["codigoColuna"],
                        properties: { codigoColuna: { type: "string" } },
                    }),
                },
            ),
        },
        "/tarefas/{codigo}/checklist/{item}": {
            patch: operation(
                ["Tarefas"],
                "Marcar ou desmarcar um item do checklist na hora (quem muda a situação ou edita a tarefa; 404 item que não é da tarefa; 400 FEITO_INVALIDO)",
                {
                    parameters: [
                        { $ref: "#/components/parameters/codigo" },
                        { name: "item", in: "path", required: true, schema: { type: "string" } },
                    ],
                    requestBody: jsonBody({
                        type: "object",
                        required: ["feito"],
                        properties: { feito: { type: "boolean" } },
                    }),
                },
            ),
        },
        "/tarefas/{codigo}/conclusao": {
            patch: operation(
                ["Tarefas"],
                "Corrigir a data de conclusão de tarefa concluída (quem muda o status ou edita a tarefa; quem concluiu não muda; 400 TAREFA_NAO_CONCLUIDA, DATA_CONCLUSAO_FUTURA, DATA_CONCLUSAO_ANTES_DO_INICIO)",
                {
                    parameters: [{ $ref: "#/components/parameters/codigo" }],
                    requestBody: jsonBody({
                        type: "object",
                        required: ["dataConclusao"],
                        properties: { dataConclusao: { type: "string", format: "date-time" } },
                    }),
                },
            ),
        },
        "/agenda": {
            get: operation(
                ["Agenda"],
                "Agenda unificada de um período: { pessoa, de, ate, itens }. Itens: reuniao (da pessoa), prazo (tarefas em que a pessoa é responsável; sem título nem código se quem pede não vê o projeto completo), capacitacao (todas, com inscrito e ministra). Só quem tem agenda.gerirTodas usa `pessoa`. 400 AGENDA_PERIODO_INVALIDO (no máximo 62 dias), 403, 404",
                {
                    parameters: [
                        { name: "de", in: "query", required: true, schema: { type: "string", example: "2026-12-01" } },
                        { name: "ate", in: "query", required: true, schema: { type: "string", example: "2026-12-31" } },
                        { name: "pessoa", in: "query", required: false, schema: { type: "string" } },
                    ],
                },
            ),
        },
        "/agenda/google": {
            get: operation(
                ["Agenda"],
                "Eventos do Google Agenda no período, lidos na hora com a conexão de QUEM PEDE (nada é guardado): { situacao, itens, cortado }. situacao: ok, indisponivel (recurso desligado), desconectado, reconectar (o Google recusou a chave; a conta fica marcada), sem_acesso (a agenda da outra pessoa não é compartilhada) ou falhou (erro ou mais de 8 s); fora de ok, itens é vazio. Agenda própria: título e link; de outra pessoa (só com agenda.gerirTodas): sem link, e sem título quando ela compartilha só ocupado/livre. Eventos criados pelo ERP não vêm. Sempre 200 quando período e permissão valem; 400 AGENDA_PERIODO_INVALIDO (no máximo 62 dias), 403, 404",
                {
                    parameters: [
                        { name: "de", in: "query", required: true, schema: { type: "string", example: "2026-12-01" } },
                        { name: "ate", in: "query", required: true, schema: { type: "string", example: "2026-12-31" } },
                        { name: "pessoa", in: "query", required: false, schema: { type: "string" } },
                    ],
                },
            ),
        },
        "/reunioes": {
            post: operation(
                ["Agenda"],
                "Criar reunião (todo logado): { titulo, descricao?, data AAAA-MM-DD, hora HH:MM, duracaoMinutos (5 a 720), local?, participantes: códigos de pessoas ativas na EJ }. Quem cria entra como participante; se quem cria conectou o Google, a reunião vira evento na agenda dele com os participantes como convidados. Resposta da reunião leva google (gravada, falhou, sem_conexao, indisponivel ou nao_gravada) e googleEstado (nunca, em_dia ou pendente); o Google usa sempre a conexão de quem criou, só depois de gravar no ERP, e falha ou demora (mais de 5 s) no Google nunca muda o resultado da operação. 400 PARTICIPANTE_INVALIDO",
                {
                    requestBody: jsonBody({
                        type: "object",
                        properties: {
                            titulo: { type: "string" },
                            descricao: { type: "string" },
                            data: { type: "string" },
                            hora: { type: "string" },
                            duracaoMinutos: { type: "integer" },
                            local: { type: "string" },
                            participantes: { type: "array", items: { type: "string" } },
                        },
                    }),
                },
            ),
        },
        "/reunioes/{codigo}": {
            get: operation(
                ["Agenda"],
                "Ficha da reunião com participantes (e-mail para o convite do Google Agenda), podeAlterar, google e googleEstado (calculados sem chamar o Google: em_dia = gravada, pendente = falhou, nunca = nao_gravada, sem_conexao ou indisponivel pela conexão de quem criou). 404 para quem não participa (a gestão vê todas)",
                {
                    parameters: [{ name: "codigo", in: "path", required: true, schema: { type: "string" } }],
                },
            ),
            put: operation(
                ["Agenda"],
                "Editar a reunião (quem criou ou a gestão; campo ausente mantém o valor; quem criou não sai). Reunião já gravada no Google (em_dia ou pendente) é atualizada lá com a conexão de quem criou; convite de novo só se mudam data, hora, duração, local ou participantes; falha deixa pendente. Reunião nunca gravada não vai ao Google pela edição. Resposta da reunião leva google (gravada, falhou, sem_conexao, indisponivel ou nao_gravada) e googleEstado (nunca, em_dia ou pendente); o Google usa sempre a conexão de quem criou, só depois de gravar no ERP, e falha ou demora (mais de 5 s) no Google nunca muda o resultado da operação. 403 sem permissão",
                {
                    parameters: [{ name: "codigo", in: "path", required: true, schema: { type: "string" } }],
                },
            ),
            delete: operation(
                ["Agenda"],
                "Excluir a reunião (quem criou ou a gestão). Sai do ERP de qualquer jeito; depois, se já estava no Google, o evento é apagado na agenda de quem criou. 200 { google: excluida, falhou (o evento pode ter ficado no Google), sem_conexao, nao_gravada ou indisponivel }. 403, 404",
                {
                    parameters: [{ name: "codigo", in: "path", required: true, schema: { type: "string" } }],
                },
            ),
        },
        "/reunioes/{codigo}/google": {
            post: operation(
                ["Agenda"],
                "Gravar ou regravar a reunião no Google Agenda de quem criou, com a conexão dele (quem criou ou a gestão; serve para tentar de novo e para reunião criada antes de conectar). Convida os participantes. Devolve a reunião com google: gravada (googleEstado em_dia), falhou (pendente se já estava no Google, senão continua nunca), sem_conexao ou indisponivel (nada muda). 403 sem permissão, 404 para quem não vê",
                {
                    parameters: [{ name: "codigo", in: "path", required: true, schema: { type: "string" } }],
                },
            ),
        },
        "/avisos": {
            get: operation(
                ["Painel"],
                "Sininho de quem está logado (sessão 32c): { numero, acao (no máximo 30: atrasada, para_aprovar, periodo_para_aprovar (sessão 34a: { pessoa, pedido, pedidoEm }), vence_hoje, vence_amanha, capacitacao), novidades (no máximo 30 avisos gravados, autor com foto; periodo_aprovado e periodo_recusado trazem pedido, e o recusado, motivo), equipe (só com gestao.visoes: carga da semana acima do limite), limiteSobrecarga (null sem gestao.visoes) }. numero = itens de ação + novidades não lidas. Tarefas só de projetos com acesso completo",
            ),
        },
        "/avisos/lidos": {
            patch: operation(
                ["Painel"],
                "Marcar avisos como lidos: { codigos?: string[] }, sem codigos marca todos; códigos de outra pessoa são ignorados. Devolve { numero }. 400 AVISOS_CODIGOS_INVALIDOS",
                {
                    requestBody: jsonBody({
                        type: "object",
                        properties: { codigos: { type: "array", items: { type: "string" } } },
                    }),
                },
            ),
        },
        "/ocupacao": {
            get: operation(
                ["Tarefas"],
                "Contagens de todas as pessoas ativas e trainees no período: [{ codigoUsuario, nome, abertas, vencem, atrasadas, emAnalise, projetos }] (todo logado; 400 PERIODO_INVALIDO)",
                { parameters: PERIODO_OCUPACAO },
            ),
        },
        "/ocupacao/{codigoUsuario}": {
            get: operation(
                ["Tarefas"],
                "Contagens de uma pessoa no período: { codigoUsuario, de, ate, contagem, itens }. Itens (abertas e atrasadas) pelo acesso de quem pede ao projeto: tarefa (título, prazo, projeto), projeto (nome e quantidade) ou outras (só a quantidade). 404 pessoa inexistente",
                {
                    parameters: [{ name: "codigoUsuario", in: "path", required: true, schema: { type: "string" } }, ...PERIODO_OCUPACAO],
                },
            ),
        },
        "/relatorios/contribuicao": {
            get: operation(
                ["Relatórios"],
                "Contribuição por pessoa no período (sessão 35a): { de, ate, classe, pessoas: [{ codigo, nome, foto, naEj, concluidas, comAtraso, noPrazo, horasEstimadas, projetos, liderou, deuCapacitacao, assistiu }] }. noPrazo e horasEstimadas podem ser nulos. Alçada: relatorios.verTodos (toda a EJ) ou relatorios.verDaArea (área do cargo e subáreas); sem as duas, 403 RELATORIOS_SEM_PERMISSAO; 400 PERIODO_INVALIDO (de e ate obrigatórios, até 5 anos)",
                { parameters: [...PERIODO_OCUPACAO, CLASSE_RELATORIO] },
            ),
        },
        "/relatorios/alocacao": {
            get: operation(
                ["Relatórios"],
                "Alocação por mês no ano: { ano, medida, pessoas: [{ codigo, nome, foto, naEj, meses: [12 números ou null], total }] }. 400 ANO_INVALIDO, MEDIDA_INVALIDA",
                {
                    parameters: [
                        { name: "ano", in: "query", required: true, schema: { type: "integer" }, description: "De 2020 ao ano que vem." },
                        {
                            name: "medida",
                            in: "query",
                            schema: { type: "string", enum: ["concluidas", "projetos"] },
                            description: "Padrão: concluidas.",
                        },
                    ],
                },
            ),
        },
        "/relatorios/resumo": {
            get: operation(
                ["Relatórios"],
                'Resumo do período: { de, ate, agrupar, classe, totais: { criadas, concluidas, atrasadasAgora, enviadasAnalise, aprovadas, devolvidas }, linhas: [{ codigo, nome, concluidas, noPrazo, atrasadas }] }. Por área (padrão), cada linha conta só os projetos da própria área; área inativa só com algum número; linha "Sem área" (codigo null) só com relatorios.verTodos. Por projeto (sessão 35b), projetos da alçada com algum número ou com datas que cruzam o período (o geral só com algum número). 400 AGRUPAR_INVALIDO',
                {
                    parameters: [
                        ...PERIODO_OCUPACAO,
                        {
                            name: "agrupar",
                            in: "query",
                            schema: { type: "string", enum: ["area", "projeto"] },
                            description: "Padrão: area.",
                        },
                        CLASSE_RELATORIO,
                    ],
                },
            ),
        },
        "/capacitacoes/opcoes": {
            get: operation(["Capacitações"], "Tipos com rótulo e se a pessoa pode gerir (gestão)"),
        },
        "/capacitacoes": {
            get: operation(
                ["Capacitações"],
                "Listar capacitações (todos; inscritos só para gestão e instrutor; média e total de avaliações)",
            ),
            post: operation(["Capacitações"], "Criar capacitação (gestão)", { requestBody: jsonBody(CORPO_CAPACITACAO) }),
        },
        "/capacitacoes/{codigo}": {
            get: operation(["Capacitações"], "Ficha da capacitação, com a avaliação da própria pessoa", { parameters: [codigo] }),
            put: operation(["Capacitações"], "Editar capacitação (gestão; vagas não podem ficar abaixo dos inscritos)", {
                parameters: [codigo],
                requestBody: jsonBody(CORPO_CAPACITACAO),
            }),
            delete: operation(["Capacitações"], "Excluir capacitação, inscrições, avaliações e material (gestão)", {
                parameters: [codigo],
            }),
        },
        "/capacitacoes/{codigo}/inscricoes": {
            post: operation(["Capacitações"], "Inscrever-se até o início (gestão pode inscrever outra pessoa com codigoUsuario)", {
                parameters: [codigo],
                requestBody: jsonBody({ type: "object", properties: { codigoUsuario: { type: "string" } } }),
            }),
        },
        "/capacitacoes/{codigo}/inscricoes/{codigoUsuario}": {
            delete: operation(["Capacitações"], "Cancelar inscrição (a própria até o início; a gestão a qualquer momento)", {
                parameters: [codigo, { name: "codigoUsuario", in: "path", required: true, schema: { type: "string" } }],
            }),
        },
        "/capacitacoes/{codigo}/presencas": {
            put: operation(
                ["Capacitações"],
                "Chamada: marcar presença depois do início (gestão ou quem ministra, sessão 28b); os inscritos fora da lista ficam ausentes",
                {
                    parameters: [codigo],
                    requestBody: jsonBody({
                        type: "object",
                        required: ["presentes"],
                        properties: { presentes: { type: "array", items: { type: "string" } } },
                    }),
                },
            ),
        },
        "/capacitacoes/{codigo}/avaliacao": {
            put: operation(["Capacitações"], "Avaliar (só quem compareceu, depois do início); avaliar de novo substitui", {
                parameters: [codigo],
                requestBody: jsonBody({
                    type: "object",
                    required: ["nota"],
                    properties: {
                        nota: { type: "integer", minimum: 1, maximum: 5 },
                        bom: { type: "string" },
                        melhorar: { type: "string" },
                    },
                }),
            }),
        },
        "/capacitacoes/{codigo}/avaliacoes": {
            get: operation(["Capacitações"], "Avaliações individuais (gestão com nome; instrutor sem nome; demais 403)", {
                parameters: [codigo],
            }),
        },
        "/capacitacoes/{codigo}/anexos": {
            post: operation(["Anexos"], "Anexar material a uma capacitação (gestão)", {
                parameters: [codigo, nomeArquivo],
                requestBody: corpoArquivo,
            }),
        },
        "/biblioteca": {
            get: operation(["Biblioteca"], "Listar os itens que a pessoa pode ver, com busca e filtros", {
                parameters: [
                    { name: "q", in: "query", schema: { type: "string" }, description: "Procura no título, conteúdo e tags." },
                    { name: "tag", in: "query", schema: { type: "string" } },
                    { name: "projeto", in: "query", schema: { type: "string" }, description: "Código do projeto." },
                    { name: "sigilo", in: "query", schema: { type: "string", enum: ["todos", "gestao", "projeto", "diretoria"] } },
                    { name: "autor", in: "query", schema: { type: "string" }, description: "Código do autor." },
                ],
            }),
            post: operation(
                ["Biblioteca"],
                "Cadastrar item (qualquer pessoa logada; vira o autor; 403 para sigilo/projeto não permitidos)",
                {
                    requestBody: jsonBody(CORPO_BIBLIOTECA),
                },
            ),
        },
        "/biblioteca/{codigo}": {
            get: operation(["Biblioteca"], "Abrir item (404 se não existe ou a pessoa não pode vê-lo)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
            }),
            put: operation(["Biblioteca"], "Editar item (autor ou gestão; 404 se invisível); sigilo e projeto conferidos só se mudarem", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                requestBody: jsonBody(CORPO_BIBLIOTECA_PUT),
            }),
            delete: operation(["Biblioteca"], "Excluir item e anexos (autor ou gestão; 404 se invisível); responde 204", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
                responses: {
                    "204": { description: "Item excluído." },
                    "401": { description: "Token inválido ou expirado." },
                    "403": { description: "Sem permissão para esta ação." },
                    "404": { description: "Item não encontrado." },
                },
            }),
        },
        "/biblioteca/{codigo}/anexos": {
            post: operation(["Anexos"], "Anexar arquivo a um item da Biblioteca (autor ou gestão; 404 se invisível)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }, nomeArquivo],
                requestBody: corpoArquivo,
            }),
        },
        "/tarefas/{codigo}/anexos": {
            get: operation(
                ["Anexos"],
                "Listar anexos da tarefa, do mais antigo ao mais novo, com podeExcluir (quem vê a tarefa; 404 se não vê)",
                { parameters: [{ $ref: "#/components/parameters/codigo" }] },
            ),
            post: operation(["Anexos"], "Anexar arquivo à tarefa (quem comenta: equipe atual do projeto; 404 se não vê)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }, nomeArquivo],
                requestBody: corpoArquivo,
            }),
        },
        "/anexos/regras": {
            get: operation(["Anexos"], "Tamanho máximo (bytes) e extensões aceitas"),
        },
        "/anexos/{codigo}": {
            get: operation(["Anexos"], "Baixar o arquivo (mesmas regras de leitura do dono; 404 se não pode ler)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
            }),
            delete: operation(["Anexos"], "Excluir anexo (quem pode alterar o dono; na tarefa, quem enviou, líder ou gestão)", {
                parameters: [{ $ref: "#/components/parameters/codigo" }],
            }),
        },
    },
};

export default swaggerSpecification;

// Rotas da fase 1 (sessão, pessoas, configurações e equipe de projeto).
const json = { requestBody: jsonBody({ type: "object" }) };
const comCodigo = (extra: object = {}) => ({ parameters: [codigo], ...extra });
const participacao = {
    parameters: [codigo, { name: "codigoParticipacao", in: "path", required: true, schema: { type: "string" } }],
};
const periodo = {
    parameters: [codigo, { name: "codigoPeriodo", in: "path", required: true, schema: { type: "string" } }],
};
const pedidoPeriodo = {
    parameters: [codigo, { name: "pedido", in: "path", required: true, schema: { type: "string" } }],
};
const rotasFase1: Record<string, Record<string, object>> = {
    "/auth/refresh": { post: operation(["Autenticação"], "Renovar a sessão com o refresh token", { security: [], ...json }) },
    "/auth/logout": {
        post: operation(["Autenticação"], "Encerrar a sessão (revoga o refresh token e o lembrete do cookie; apaga o cookie)", {
            security: [],
            ...json,
        }),
    },
    "/auth/retomar": {
        post: operation(
            ["Autenticação"],
            "Abrir sessão de aba com o cookie konvex_lembrar (Manter conectado); devolve cookie novo com o mesmo prazo, 401 apaga o cookie",
            { security: [] },
        ),
    },
    "/auth/me": { get: operation(["Autenticação"], "Dados da pessoa logada") },
    "/auth/permissoes": { get: operation(["Autenticação"], "Ações liberadas e menu da pessoa logada") },
    "/auth/esqueci-senha": {
        post: operation(
            ["Autenticação"],
            "Pedir link de redefinição (resposta igual exista o e-mail ou não; 10 pedidos por IP em 15 min)",
            {
                security: [],
                ...json,
            },
        ),
    },
    "/auth/link-senha/{token}": {
        get: operation(["Autenticação"], "Consultar o link de senha (tipo e primeiro nome)", {
            security: [],
            parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
        }),
        post: operation(["Autenticação"], "Definir a senha pelo link (uso único; devolve a sessão)", {
            security: [],
            parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
            ...json,
        }),
    },
    "/usuarios/{codigo}/link-senha": {
        post: operation(["Usuários"], "Reenviar convite ou mandar link de redefinição (gestão; nunca devolve o link)", {
            parameters: [{ $ref: "#/components/parameters/codigo" }],
        }),
    },
    "/auth/senha": { put: operation(["Autenticação"], "Trocar a própria senha", json) },
    "/auth/foto": {
        put: operation(
            ["Autenticação"],
            "Trocar a própria foto (corpo cru JPEG, PNG ou WebP, até 300 KB; gravada como WebP 256x256; devolve { foto })",
            {
                requestBody: { required: true, content: { "image/*": { schema: { type: "string", format: "binary" } } } },
            },
        ),
        delete: operation(["Autenticação"], "Remover a própria foto"),
    },
    "/fotos/{arquivo}": {
        get: operation(["Usuários"], "Foto de perfil (pública; nome UUID.webp; 404 se não existe)", {
            security: [],
            parameters: [{ name: "arquivo", in: "path", required: true, schema: { type: "string" } }],
        }),
    },
    "/auth/perfil": {
        put: operation(
            ["Autenticação"],
            "Editar os próprios dados (telefone, emailPessoal, LinkedIn, githubUrl, curso, ingresso (AAAA/1 ou AAAA/2), bio, nascimento (AAAA-MM-DD; de 14 a 100 anos, 400 NASCIMENTO_INVALIDO; quem já tem não apaga, 400 NASCIMENTO_OBRIGATORIO), avisosEmail (verdadeiro ou falso; 400 AVISOS_EMAIL_INVALIDO))",
            json,
        ),
    },
    "/usuarios/{codigo}": {
        get: operation(["Usuários"], "Consultar pessoa", comCodigo()),
    },
    "/usuarios/{codigo}/perfil": {
        get: operation(
            ["Usuários"],
            "Perfil: projetos, períodos nas áreas, capacitações e podeGerir (RF-013). usuario.aniversario (MM-DD) para todos; usuario.nascimento (AAAA-MM-DD) só para a própria pessoa e para quem gere o cadastro dela",
            comCodigo(),
        ),
    },
    "/aniversariantes/hoje": {
        get: operation(
            ["Usuários"],
            "Aniversariantes do dia em São Paulo (sessão 34a; todo logado): { dia (AAAA-MM-DD), visto, pessoas: [{ codigo, nome, nomeExibicao, foto, cargo, area }] }. Só quem está na EJ; nunca o ano nem a idade. Quem nasceu em 29/02 aparece em 28/02 nos anos comuns",
        ),
    },
    "/aniversariantes/visto": {
        post: operation(["Usuários"], "Marcar que quem está logado já viu a tela de parabéns hoje. 204"),
    },
    "/google/situacao": {
        get: operation(
            ["Usuários"],
            "Conta Google de quem está logado (sessão 34b; todo logado; não chama o Google): { disponivel, conectado, email, precisaReconectar }. disponivel false = recurso desligado no servidor",
        ),
    },
    "/google/conectar": {
        post: operation(
            ["Usuários"],
            "Começar a conexão (corpo {}): devolve { url } do consentimento do Google, com um estado de uso único que vale 10 minutos. 409 GOOGLE_INDISPONIVEL com o recurso desligado",
            json,
        ),
    },
    "/google/retorno": {
        get: {
            ...operation(
                ["Usuários"],
                "Volta do consentimento (pública; quem chama é o navegador, vindo do Google). Responde sempre 302 para APP_URL/#/perfil?google=<motivo>: ok, cancelado, outra_conta (conta diferente do e-mail de login), fora_do_dominio, sem_permissao (sem a permissão da agenda), expirado (estado ausente, usado, vencido ou pessoa fora da EJ) ou falhou. Nunca leva detalhe técnico",
                {
                    security: [],
                    parameters: ["code", "state", "error"].map((name) => ({
                        name,
                        in: "query",
                        required: false,
                        schema: { type: "string" },
                    })),
                },
            ),
            responses: { "302": { description: "Redireciona para o Meu perfil com o motivo em ?google=." } },
        },
    },
    "/google/conexao": {
        delete: operation(
            ["Usuários"],
            "Desconectar: revoga a chave no Google (se falhar, segue) e apaga a conta. 204, também sem conta conectada. Os eventos já criados continuam no Google",
        ),
    },
    "/usuarios/{codigo}/periodos": {
        get: operation(["Usuários"], "Períodos da pessoa nas áreas (abertos primeiro; todos os logados)", comCodigo()),
        post: operation(
            ["Usuários"],
            "Lançar período: { codigoArea, codigoCargo?, inicio, fim? } (gestores; 400 PERIODO_SOBREPOSTO)",
            comCodigo(json),
        ),
    },
    "/usuarios/{codigo}/periodos/{codigoPeriodo}": {
        put: operation(["Usuários"], "Corrigir período: área, cargo e datas (gestores)", { ...periodo, ...json }),
        delete: operation(["Usuários"], "Excluir período (gestores)", periodo),
    },
    "/usuarios/{codigo}/periodos/{codigoPeriodo}/troca": {
        post: operation(
            ["Usuários"],
            "Trocar o cargo de um período aberto, guardando o histórico (sessão 32a; gestores): { codigoCargo, data }. O período atual termina em data e outro, na mesma área com o cargo novo, começa em data. 400 TROCA_SO_ABERTO, TROCA_MESMO_CARGO, TROCA_DATA",
            { ...periodo, ...json },
        ),
    },
    "/usuarios/{codigo}/pedidos-periodo": {
        get: operation(
            ["Usuários"],
            "Pedidos de período da pessoa (sessão 34a): pendentes e recusados dos últimos 30 dias, cada um com podeDecidir e decididoPorNome. Só a própria pessoa e quem gere o cadastro dela (403 para os demais)",
            comCodigo(),
        ),
        post: operation(
            ["Usuários"],
            "Pedir a inclusão de um período passado: { codigoArea, codigoCargo?, inicio, fim }. Só a própria pessoa (403). 400 PEDIDO_SO_PASSADO (sem fim ou fim depois de hoje), PEDIDO_LIMITE (20 pendentes); 409 PEDIDO_SOBREPOSTO (cruza com período ou com outro pedido pendente na mesma área). O pedido não vira período até ser aprovado",
            comCodigo(json),
        ),
    },
    "/usuarios/{codigo}/pedidos-periodo/{pedido}": {
        delete: operation(["Usuários"], "Cancelar um pedido pendente (só a própria pessoa). 204; 409 PEDIDO_JA_DECIDIDO", pedidoPeriodo),
    },
    "/usuarios/{codigo}/pedidos-periodo/{pedido}/aprovar": {
        post: operation(
            ["Usuários"],
            "Aprovar o pedido: cria o período e devolve { pedido, periodo }. Quem gere a pessoa e, se o pedido tem cargo, está acima dele (403). 409 PEDIDO_JA_DECIDIDO; 409 com o código da regra do período (ex.: PERIODO_SOBREPOSTO) se ele já não cabe, e o pedido segue pendente",
            pedidoPeriodo,
        ),
    },
    "/usuarios/{codigo}/pedidos-periodo/{pedido}/recusar": {
        post: operation(
            ["Usuários"],
            "Recusar o pedido: { motivo } (obrigatório, até 500; 400 MOTIVO_OBRIGATORIO, MOTIVO_LONGO). Mesma permissão do aprovar. 409 PEDIDO_JA_DECIDIDO",
            { ...pedidoPeriodo, ...json },
        ),
    },
    "/usuarios/{codigo}/status": {
        patch: operation(
            ["Usuários"],
            "Mudar status: ativo, trainee, inativo (RF-011). { status, motivoSaida?, dataSaida?, encerrarParticipacoes? }: motivoSaida obrigatório ao mudar para inativo (até 500; 400 MOTIVO_SAIDA_OBRIGATORIO). Trainee para ativo grava fimTrainee; voltar a ativo apaga motivo e data de saída",
            comCodigo(json),
        ),
    },
    "/areas": {
        get: operation(["Configurações"], "Listar áreas"),
        post: operation(["Configurações"], "Criar área (diretores): { nome, codigoAreaPai?, ativa?, temGeral? }", json),
    },
    "/areas/{codigo}": {
        put: operation(
            ["Configurações"],
            "Editar área (diretores): { nome, codigoAreaPai?, ativa?, temGeral? }; temGeral false exclui o projeto geral (409 GERAL_COM_TAREFAS se tiver tarefas)",
            comCodigo(json),
        ),
    },
    "/cargos": {
        get: operation(["Configurações"], "Listar cargos"),
        post: operation(["Configurações"], "Criar cargo (diretores)", json),
    },
    "/cargos/{codigo}": {
        put: operation(
            ["Configurações"],
            "Editar cargo (config.estrutura; só cargos abaixo do seu; `posicao` 1 = presidente, fixa; 409 CARGO_COM_OCUPANTES ao desativar)",
            comCodigo(json),
        ),
    },
    "/permissoes": {
        get: operation(
            ["Configurações"],
            "Grade de permissões (sessão 31a; permissoes.gerir): { catalogo, colunas: [{ chave, nome, posicao, permissoes, podeAlterar }] }",
        ),
    },
    "/permissoes/{chave}": {
        put: {
            ...operation(
                ["Configurações"],
                "Gravar as permissões de um cargo ou dos conjuntos sem_cargo/trainee ({ permissoes: string[] }); só abaixo do seu cargo e só permissões que você tem (403); desconhecida = 400",
                json,
            ),
            parameters: [{ name: "chave", in: "path", required: true, schema: { type: "string" } }],
        },
    },
    "/config/precificacao": {
        get: operation(["Configurações"], "Regras da simulação de precificação (quem tem precificacao.simular)"),
        put: operation(
            ["Configurações"],
            "Gravar as regras da precificação (diretores; todos os campos obrigatórios; 400 REGRA_PRECIFICACAO_INVALIDA)",
            json,
        ),
    },
    "/config/avisos": {
        get: operation(["Configurações"], "Limite de sobrecarga do sininho ({ limiteSobrecarga }; quem tem gestao.visoes)"),
        put: operation(
            ["Configurações"],
            "Gravar o limite de sobrecarga ({ limiteSobrecarga } inteiro de 1 a 99; config.estrutura; 400 LIMITE_SOBRECARGA_INVALIDO)",
            json,
        ),
    },
    "/certificados": {
        get: operation(
            ["Projetos"],
            "Certificados da pessoa (sessão 36): [{ codigoLote, codigoProjeto, projeto, situacao (aguardando_presidente | aguardando_orientador | disponivel), codigoCertificado }]",
        ),
    },
    "/certificados/lotes": {
        get: operation(["Projetos"], "Lotes aguardando o presidente ou o professor e os assinados (só o presidente; outros 403)"),
    },
    "/certificados/lotes/{codigo}": {
        get: operation(
            ["Projetos"],
            "Lote para o presidente: projeto, situação, assinaturas, orientador e itens (calculados antes da assinatura, congelados depois)",
            comCodigo(),
        ),
    },
    "/certificados/lotes/{codigo}/assinar": {
        post: operation(
            ["Projetos"],
            "Presidente assina com { senha }: congela os certificados e manda o link ao professor. 400 SENHA_INCORRETA, 400 CERTIFICADO_SEM_ORIENTADOR, 409 LOTE_NAO_AGUARDA",
            comCodigo(json),
        ),
    },
    "/certificados/lotes/{codigo}/reenviar": {
        post: operation(["Projetos"], "Presidente gera link novo ao professor (o anterior deixa de valer); 503 EMAIL_FALHOU", comCodigo()),
    },
    "/certificados/lotes/{codigo}/cancelar": {
        post: operation(["Projetos"], "Presidente descarta o lote que aguarda a assinatura dele", comCodigo()),
    },
    "/certificados/{codigo}": {
        get: operation(["Projetos"], "Certificado assinado (da própria pessoa; o presidente vê qualquer um)", comCodigo()),
    },
    "/assinatura/{token}": {
        get: operation(
            ["Certificados (público)"],
            "Professor orientador: projeto, certificados e e-mail mascarado do link (404 LINK_INVALIDO)",
            {
                security: [],
                parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
            },
        ),
    },
    "/assinatura/{token}/codigo": {
        post: operation(
            ["Certificados (público)"],
            "Manda código de 6 dígitos ao e-mail do professor (10 min; novo só depois de 60 s, 400 CODIGO_RECENTE)",
            {
                security: [],
                parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
            },
        ),
    },
    "/assinatura/{token}/assinar": {
        post: operation(
            ["Certificados (público)"],
            "Professor assina com { codigo } (5 erros invalidam; 400 CODIGO_INVALIDO, 400 CODIGO_EXPIRADO)",
            {
                security: [],
                parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
                ...json,
            },
        ),
    },
    "/validacao/{codigo}": {
        get: operation(["Certificados (público)"], "Validação pública do certificado assinado (404 se não existe ou não assinado)", {
            security: [],
            ...comCodigo(),
        }),
    },
    "/config/certificado": {
        get: operation(["Configurações"], "Professor orientador do certificado ({ orientadorNome, orientadorEmail }; config.estrutura)"),
        put: operation(
            ["Configurações"],
            "Gravar o professor orientador (nome até 120 caracteres; e-mail válido; config.estrutura; 400 NOME_CERTIFICADO_INVALIDO, 400 EMAIL_ORIENTADOR_INVALIDO)",
            json,
        ),
    },
    "/pausas": {
        get: operation(
            ["Configurações"],
            "Feriados e pausas da Konvex (todo logado): [{ codigo, nome, tipo, inicio, fim }], datas AAAA-MM-DD",
        ),
    },
    "/config/pausas": {
        put: operation(
            ["Configurações"],
            "Gravar a lista inteira de feriados e pausas ({ pausas: [{ codigo?, nome, tipo feriado|pausa, inicio, fim }] }; config.estrutura; 400 PAUSA_INVALIDA)",
            json,
        ),
    },
    "/senioridades/{codigo}": {
        put: operation(["Configurações"], "Editar nome e ordem da senioridade (diretores)", comCodigo(json)),
        delete: operation(["Configurações"], "Excluir senioridade que ninguém usa (409 SENIORIDADE_EM_USO)", comCodigo()),
    },
    "/classes-projeto": {
        get: operation(["Configurações"], "Listar classes de projeto (landing page, CRM...; sessão 31b)"),
        post: operation(["Configurações"], "Criar classe ({ nome, ordem? }; configuracoes.estrutura; 409 CLASSE_DUPLICADA)", json),
    },
    "/classes-projeto/{codigo}": {
        put: operation(["Configurações"], "Renomear ou reordenar a classe ({ nome, ordem? }; sem exclusão)", comCodigo(json)),
    },
    "/projetos/{codigo}/membros": { post: operation(["Projetos"], "Adicionar pessoa à equipe (RF-022)", comCodigo(json)) },
    "/projetos/{codigo}/membros/{codigoParticipacao}": {
        put: operation(["Projetos"], "Editar função e responsabilidades", { ...participacao, ...json }),
    },
    "/projetos/{codigo}/membros/{codigoParticipacao}/datas": {
        patch: operation(
            ["Projetos"],
            "Corrigir datas na equipe (sessão 33a): { dataEntrada, dataSaida? }; dataSaida só de quem já saiu (400 PARTICIPACAO_ATIVA); datas no futuro = 400 ENTRADA_NO_FUTURO / SAIDA_NO_FUTURO; passagens da mesma pessoa não se cruzam (400 PARTICIPACOES_SOBREPOSTAS)",
            { ...participacao, ...json },
        ),
    },
    "/projetos/{codigo}/membros/{codigoParticipacao}/encerrar": {
        post: operation(["Projetos"], "Encerrar participação", { ...participacao, ...json }),
    },
    "/projetos/{codigo}/lixeira": {
        get: operation(
            ["Tarefas"],
            "Lixeira de tarefas do projeto (sessão 32b): [{ codigo, titulo, excluidaEm, excluidaPor, ate, podeRestaurar }]; 403 PROJETO_SEM_ACESSO",
            comCodigo(),
        ),
        delete: operation(
            ["Tarefas"],
            "Esvaziar a lixeira: apaga de vez as que a pessoa pode restaurar; devolve { apagadas, mantidas }; 403 PROJETO_SEM_ACESSO",
            comCodigo(),
        ),
    },
    "/tarefas/{codigo}/restaurar": {
        post: operation(["Tarefas"], "Tirar a tarefa da lixeira (quem excluiu ou quem pode editar; 404 fora da lixeira)", comCodigo()),
    },
    "/projetos/{codigo}/colunas": {
        put: operation(
            ["Projetos"],
            "Gravar as colunas do quadro ({ colunas: [{ codigo?, nome, cor, papel }] na ordem, destinos?: { codigoDaColunaExcluida: codigoDoDestino } }; só o líder e a gestão; 2 a 12 colunas, uma entrada e uma concluida; 400 DESTINO_COLUNA_OBRIGATORIO, 409 QUADRO_MUDOU). Devolve as colunas gravadas. O projeto (GET /projetos e /projetos/{codigo}) traz `colunas`; o cartão não. Quem só tem o cartão: 403 PROJETO_SEM_ACESSO.",
            comCodigo(json),
        ),
    },
    "/projetos/{codigo}/fases": {
        get: operation(
            ["Projetos"],
            "Fases do cronograma na ordem ([{ codigo, nome, entrega, cor, ordem }]); só quem tem o projeto completo (cartão: 403 PROJETO_SEM_ACESSO).",
            comCodigo(),
        ),
        put: operation(
            ["Projetos"],
            "Gravar as fases ({ fases: [{ codigo?, nome, entrega?, cor }] na ordem, conhecidas?: códigos das fases que a tela viu (outra pessoa criou ou excluiu fase = 409 CRONOGRAMA_MUDOU); só o líder e a gestão; nome 1 a 80, entrega até 300; 400 FASES_INVALIDAS, 400 FASE_NOME_REPETIDO, 400 PROJETO_GERAL_FIXO, 409 CRONOGRAMA_MUDOU). Tarefas das fases excluídas ficam sem fase. Devolve as fases gravadas.",
            comCodigo(json),
        ),
    },
    "/projetos/{codigo}/requisitos": {
        get: operation(
            ["Projetos"],
            "Requisitos do projeto (sessão 33b) na ordem RF, RNF, RN, AC ([{ codigo, tipo, numero, texto, rotulo }]); só quem tem o projeto completo.",
            comCodigo(),
        ),
        post: operation(
            ["Projetos"],
            "Criar requisitos ({ tipo: RF | RNF | RN | AC, textos: string[] }; vazios ignorados, até 200; numerados a partir do maior do tipo). Só o líder e a gestão (403 REQUISITO_SEM_PERMISSAO); 400 REQUISITO_TIPO_INVALIDO, REQUISITOS_INVALIDOS, REQUISITOS_VAZIOS, REQUISITOS_DEMAIS, PROJETO_GERAL_FIXO.",
            comCodigo(json),
        ),
    },
    "/projetos/{codigo}/requisitos/{requisito}": {
        put: operation(
            ["Projetos"],
            "Editar o texto do requisito ({ texto }; o tipo não muda). Só o líder e a gestão; 404 se não é do projeto.",
            {
                ...json,
                parameters: [
                    { $ref: "#/components/parameters/codigo" },
                    { name: "requisito", in: "path", required: true, schema: { type: "string" } },
                ],
            },
        ),
        delete: operation(
            ["Projetos"],
            "Excluir requisito sem tarefa ligada (ligado, mesmo na lixeira = 409 REQUISITO_EM_USO). Só o líder e a gestão.",
            {
                parameters: [
                    { $ref: "#/components/parameters/codigo" },
                    { name: "requisito", in: "path", required: true, schema: { type: "string" } },
                ],
            },
        ),
    },
    "/projetos/{codigo}/lider": {
        put: operation(["Projetos"], "Definir o líder ({ codigoUsuario } da equipe atual, ou null)", comCodigo(json)),
    },
    "/tarefas/{codigo}/historico": {
        get: operation(
            ["Tarefas"],
            "Histórico da tarefa (sessão 32b): eventos em ordem com autor, colunas e pessoas resolvidos; 404 para quem não vê a tarefa",
            comCodigo(),
        ),
    },
    "/tarefas/{codigo}/comentarios": {
        get: operation(["Tarefas"], "Listar comentários da tarefa", comCodigo()),
        post: operation(["Tarefas"], "Comentar (equipe atual, líder ou gestão)", comCodigo(json)),
    },
    "/tarefas/{codigo}/comentarios/{codigoComentario}": {
        delete: operation(["Tarefas"], "Apagar comentário (autor, líder ou gestão)", {
            parameters: [
                { $ref: "#/components/parameters/codigo" },
                { name: "codigoComentario", in: "path", required: true, schema: { type: "string" } },
            ],
        }),
    },
};
const caminhos = (swaggerSpecification as any).paths;
for (const [caminho, metodos] of Object.entries(rotasFase1)) {
    caminhos[caminho] = { ...(caminhos[caminho] ?? {}), ...metodos };
}
caminhos["/senioridades"].post = operation(["Configurações"], "Criar senioridade (diretores)", json);
caminhos["/projetos/{codigo}"] = {
    ...(caminhos["/projetos/{codigo}"] ?? {}),
    get: operation(["Projetos"], "Consultar projeto: completo ou cartão (sessão 27a), sempre 200 para quem está logado", {
        ...comCodigo(),
        responses: {
            ...operation([], "").responses,
            "404": { description: "Projeto não encontrado." },
        },
    }),
};
