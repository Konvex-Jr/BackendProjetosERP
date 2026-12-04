/**
 * Textos de erro mostrados ao usuário, num lugar só para manter o tom e evitar repetição.
 * Regra da casa: dizer qual campo ou valor está errado e o que é aceito.
 */
export const MENSAGENS_DE_ERRO = {
    VALIDACAO: {
        EMAIL_INVALIDO: "O e-mail informado é inválido.",
        CAMPO_OBRIGATORIO: "O campo é obrigatório.",
        NOME_OBRIGATORIO: "O nome do usuário é obrigatório.",
        EMAIL_OBRIGATORIO: "O e-mail do usuário é obrigatório.",
        SENIORIDADE_OBRIGATORIA: "A senioridade é obrigatória para todos os perfis.",
        SENIORIDADE_INCOMPATIVEL: "A senioridade informada não é compatível com o usuário.",
    },

    AUTENTICACAO: {
        CREDENCIAIS_INVALIDAS: "E-mail ou senha inválidos.",
        ACESSO_NAO_AUTORIZADO: "Acesso não autorizado.",
        TOKEN_EXPIRADO: "O token de acesso expirou.",
        LINK_SENHA_INVALIDO: 'Este link não vale mais. Peça um novo em "Esqueci a senha".',
    },

    USUARIO: {
        AVISOS_EMAIL_INVALIDO: "Avisos por e-mail precisa ser verdadeiro ou falso.",
        CURSO_OBRIGATORIO: "Informe o curso (curso).",
        CURSO_INVALIDO: (cursos: readonly string[]) => `O curso (curso) deve ser um destes: ${cursos.join(", ")}.`,
        TELEFONE_INVALIDO: "O telefone (telefone) deve ter 10 ou 11 dígitos, como (11) 98765-4321.",
        INGRESSO_INVALIDO: "O ingresso (ingresso) deve ser no formato AAAA/1 ou AAAA/2 (ex.: 2025/1), de 2000 até o semestre atual.",
        FIM_TRAINEE_ANTES_DA_ENTRADA: "O fim do trainee (fimTrainee) não pode ser antes da data de entrada (dataEntrada).",
        FIM_TRAINEE_NO_FUTURO: "O fim do trainee (fimTrainee) não pode ser no futuro.",
        ENTRADA_NO_FUTURO: "A data de entrada na EJ não pode ser no futuro.",
        NASCIMENTO_INVALIDO: "A data de nascimento (nascimento) deve ser uma data real, de quem tem de 14 a 100 anos.",
        NASCIMENTO_OBRIGATORIO: "Informe a data de nascimento (nascimento): ela não pode ficar vazia.",
        FIM_TRAINEE_COM_TRAINEE: "Quem ainda é trainee não tem fim do trainee (fimTrainee).",
        EMAIL_PESSOAL_INVALIDO: "O e-mail pessoal (emailPessoal) deve ser um e-mail válido de até 254 caracteres.",
        MOTIVO_SAIDA_OBRIGATORIO: "Informe o motivo da saída (motivoSaida).",
        MOTIVO_SAIDA_LONGO: "O motivo da saída (motivoSaida) deve ter até 500 caracteres.",
        SAIDA_NO_FUTURO: "A data de saída (dataSaida) não pode ser no futuro.",
        NAO_ENCONTRADO: "Usuário não encontrado.",
        EMAIL_FORA_DO_DOMINIO: (dominio: string) => `Use o e-mail da Konvex (@${dominio}).`,
        PESSOA_SEM_ACESSO: "Esta pessoa não tem acesso ao sistema.",
        EMAIL_JA_CADASTRADO: "Este e-mail já está cadastrado.",
        STATUS_TRAINEE_SO_NA_ENTRADA: "Trainee é só a etapa de entrada; ninguém volta a ser trainee.",
        LIDER_SEM_PERMISSAO: 'Esta pessoa não pode liderar projetos (permissão "Pode ser líder de projeto" do cargo).',
        SEM_BIBLIOTECA: "Você não tem acesso à Biblioteca.",
    },

    PROJETO: {
        NOME_OBRIGATORIO: "O nome do projeto é obrigatório.",
        DESCRICAO_OBRIGATORIA: "A descrição do projeto é obrigatória.",
        NAO_ENCONTRADO: "Projeto não encontrado.",
        AREA_OBRIGATORIA_INTERNO: "Projeto interno precisa de uma área.",
        GERAL_FIXO: "O projeto geral da área não pode ser editado, excluído nem arquivado.",
        TIPO_INVALIDO: "O campo tipo deve ser cliente ou interno.",
        GERAL_INTERNO: "O projeto geral da área é sempre interno.",
        SEM_ACESSO_AO_CRIAR: "Você ficaria sem acesso ao projeto: coloque-se na equipe ou escolha a área do seu cargo.",
        SEM_ACESSO: "Você vê só o cartão deste projeto: os detalhes são da equipe e de quem tem acesso pelo cargo.",
        CLASSE_OBRIGATORIA: "Escolha a classe do projeto (codigoClasse), como landing page, CRM ou SaaS.",
        CLASSE_NAO_ENCONTRADA: "Classe de projeto não encontrada (codigoClasse).",
        AREA_OBRIGATORIA_CLIENTE: "Projeto de cliente precisa de uma área (codigoArea).",
        CLIENTES_SEM_PERMISSAO: 'Só quem tem a permissão "Vê dados do cliente e contratos" altera os clientes do projeto.',
        GERAL_COM_TAREFAS: (quantidade: number) =>
            `O projeto geral desta área tem ${quantidade} ${quantidade === 1 ? "tarefa" : "tarefas"}. Mova ou exclua as tarefas antes.`,
        ENTRADA_EQUIPE_NO_FUTURO: "A entrada na equipe (dataEntrada) não pode ser no futuro.",
        SAIDA_EQUIPE_NO_FUTURO: "A saída da equipe (dataSaida) não pode ser no futuro.",
        SAIDA_DE_QUEM_ESTA: "Quem está na equipe não tem data de saída (dataSaida): use Encerrar para tirar a pessoa.",
        PARTICIPACOES_SOBREPOSTAS: "Essas datas cruzam outra passagem da mesma pessoa por este projeto.",
    },

    CLIENTES: {
        LISTA_INVALIDA: "Os clientes (clientes) devem ser uma lista de até 10 clientes.",
        NOME_OBRIGATORIO: (n: number) => `Informe o nome do cliente ${n}.`,
        CAMPO_INVALIDO: (campo: string, maximo: number) => `O campo ${campo} deve ser um texto de até ${maximo} caracteres.`,
        TELEFONE_INVALIDO: (n: number) => `O telefone do cliente ${n} deve ter de 10 a 13 dígitos, como (34) 98765-4321.`,
        EMAIL_INVALIDO: (n: number) => `O e-mail do cliente ${n} é inválido.`,
    },

    CLASSE: {
        NOME_INVALIDO: "O nome da classe é obrigatório e deve ter até 80 caracteres.",
        NAO_ENCONTRADA: "Classe de projeto não encontrada.",
        DUPLICADA: "Já existe uma classe com esse nome.",
    },

    SENIORIDADE: {
        EM_USO: (n: number) =>
            `Esta senioridade está em uso por ${n} ${n === 1 ? "pessoa" : "pessoas"}. Troque a senioridade delas em Pessoas antes de excluir.`,
    },

    PRECIFICACAO: {
        REGRA_INVALIDA: (campo: string, minimo: number, maximo: number, inteiro: boolean) =>
            `A regra "${campo}" deve ser um número ${inteiro ? "inteiro " : ""}de ${minimo} a ${maximo}.`,
        MARGEM_MINIMA_ACIMA: "A margem mínima (margemMinima) não pode ser maior que a margem padrão (margem).",
    },

    PERMISSOES: {
        SEM_PERMISSAO: "Você não tem permissão para ver ou alterar as permissões.",
        COLUNA_NAO_ENCONTRADA: "Cargo não encontrado.",
    },

    HIERARQUIA: {
        SEM_GERIR_PESSOAS: "Você não tem permissão para gerir pessoas.",
        PROPRIO: "Você não pode alterar o próprio cadastro nem os próprios períodos pela gestão; peça a quem está acima de você.",
        PESSOA_ACIMA: "Você só gere pessoas com cargo abaixo do seu.",
        SO_ABAIXO: "Você só altera cargos abaixo do seu.",
        CARGO_ACIMA: "Você só dá cargos abaixo do seu.",
        POSICAO_ACIMA: "A posição do cargo precisa ficar abaixo da sua.",
        PRESIDENTE_FIXO: "O cargo do presidente pode tudo e fica sempre na posição 1.",
        NAO_PODE_CONCEDER: (rotulo: string) => `Você não pode dar a permissão "${rotulo}", porque não a tem.`,
        PRESIDENTE_VAGO: "O cargo do presidente não pode ficar vago: dê o cargo a outra pessoa antes de encerrar este período.",
    },

    CARGO: {
        COM_OCUPANTES: "Este cargo tem pessoas num período aberto: encerre ou troque os períodos antes de desativá-lo.",
        POSICAO_INVALIDA: "A posição do cargo (posicao) deve ser um número inteiro a partir de 1 (1 = presidente).",
        PERMISSOES_INVALIDAS: "As permissões (permissoes) devem ser uma lista.",
        PERMISSAO_INVALIDA: (valor: string) => `Permissão desconhecida (permissoes): "${valor}".`,
    },

    AREA: {
        OBRIGATORIA_FIXA: (nome: string) => `A área "${nome}" é a de todos: não pode ser desativada nem ficar abaixo de outra área.`,
    },

    PERIODO: {
        SEMPRE_EM_PROJETOS:
            "Todos ficam sempre na área Projetos (ou numa subárea dela). Abra o período na outra área de Projetos antes de encerrar este.",
        INICIO_NO_FUTURO: "O início do período na área não pode ser no futuro.",
        FIM_NO_FUTURO: "O fim do período na área não pode ser no futuro.",
        FIM_NAO_DEPOIS_DO_INICIO: "O fim do período na área deve ser depois do início.",
        SOBREPOSTO: (inicio: string, fim: string | null) =>
            `Já existe um período nesta área que se sobrepõe a este (de ${inicio} ${fim ? `até ${fim}` : "em aberto"}).`,
        SOBREPOSTO_SEM_DATAS: "Já existe um período nesta área que se sobrepõe a este.",
        AREA_INATIVA: "A área informada está inativa.",
        AREA_INATIVA_NAO_REABRE: "A área deste período está inativa: o período não pode ser reaberto. Informe a data de fim.",
        AREA_OBRIGATORIA: "Informe a área do período (campo codigoArea).",
        CARGO_INATIVO: "O cargo informado está inativo.",
        PESSOA_FORA_DA_EJ: "Só pessoas Ativas ou Trainees têm período em aberto; informe a data de fim.",
        FIM_DEPOIS_DA_SAIDA: "O fim do período na área não pode ser depois da saída da pessoa.",
        TROCA_SO_ABERTO: "Só dá para trocar o cargo de um período em aberto.",
        TROCA_MESMO_CARGO: "Escolha um cargo diferente do atual (campo codigoCargo).",
        TROCA_DATA: (inicio: string) => `A data da troca (campo data) deve ser depois do início do período atual (${inicio}).`,
    },

    PEDIDO_PERIODO: {
        SO_A_PROPRIA_PESSOA: "Só a própria pessoa pede a inclusão de um período ou cancela o pedido.",
        SEM_ACESSO: "Só a própria pessoa e quem gere o cadastro dela veem os pedidos de período.",
        SO_PASSADO: "O pedido é só para períodos já encerrados: informe o fim (fim), até hoje. O período atual é com a gestão.",
        SOBREPOSTO_A_PEDIDO: (inicio: string, fim: string) =>
            `Você já tem um pedido aguardando aprovação nesta área que se sobrepõe a este (de ${inicio} até ${fim}).`,
        LIMITE: (maximo: number) => `Você já tem ${maximo} pedidos aguardando aprovação. Espere a decisão ou cancele algum.`,
        JA_DECIDIDO: "Este pedido já foi decidido ou cancelado. Recarregue a página.",
        MOTIVO_OBRIGATORIO: "Informe o motivo da recusa (motivo).",
        MOTIVO_LONGO: (maximo: number) => `O motivo da recusa (motivo) deve ter até ${maximo} caracteres.`,
    },

    TAREFA: {
        REQUISITO_INVALIDO: "Algum requisito escolhido não existe neste projeto. Recarregue a tarefa e escolha de novo.",
        REQUISITOS_INVALIDOS: "Envie os requisitos da tarefa (requisitos) como lista de códigos, ou null para nenhum.",
        GERAL_SEM_REQUISITOS: "O projeto geral da área não tem requisitos.",
        CRONOGRAMA_SO_LIDER: "Só o líder do projeto e a gestão mudam fase, pronto quando, horas, dependências e requisitos da tarefa.",
        CONCLUIDA_NAO_EXCLUI: "Tarefa concluída não pode ser excluída.",
        SEM_PERMISSAO_RESTAURAR: "Só quem excluiu a tarefa ou quem pode editá-la a restaura.",
        TITULO_OBRIGATORIO: "O título da tarefa é obrigatório.",
        DEPENDENCIA_PROPRIA: "Uma tarefa não pode depender dela mesma.",
        DEPENDENCIA_OUTRO_PROJETO: "A tarefa predecessora deve pertencer ao mesmo projeto.",
        DEPENDENCIA_NAO_ENCONTRADA: (codigo: string) => `Tarefa predecessora não encontrada: ${codigo}.`,
        DEPENDENCIA_CIRCULAR: (titulo: string) => `A dependência criaria um ciclo: a tarefa "${titulo}" já depende desta.`,
        DEPENDENCIAS_INVALIDAS: "Envie as predecessoras (dependeDe) como uma lista de códigos de tarefas.",
        PRONTO_QUANDO_LONGO: 'O campo "Pronto quando" (prontoQuando) deve ter no máximo 300 caracteres.',
        HORAS_INVALIDAS:
            "As horas estimadas (horasEstimadas) devem ser um número maior que zero, até 9999,9, com no máximo uma casa decimal.",
        FASE_INVALIDA: "A fase (codigoFase) não existe neste projeto.",
        FASE_INVALIDA_FORMATO: "A fase (codigoFase) deve ser o código de uma fase (texto) ou null.",
        PRONTO_QUANDO_INVALIDO: 'O campo "Pronto quando" (prontoQuando) deve ser texto ou null.',
        STATUS_INVALIDO: "Situação inválida. Use pendente, andamento, analise ou concluida.",
        COLUNA_OBRIGATORIA: "Informe a coluna de destino (campo codigoColuna).",
        ANTES_DE_INVALIDO: "O campo antesDe deve ser o código de uma tarefa ou nulo.",
        PROJETO_OBRIGATORIO: "Escolha o projeto da tarefa.",
        SEM_PERMISSAO_EDITAR: "Só o líder, a gestão ou quem criou a tarefa podem fazer isso.",
        TAREFA_MUDOU: "A tarefa mudou desde que o painel abriu. Confira e tente de novo.",
        STATUS_ESPERADO_INVALIDO: "Situação esperada (statusEsperado) inválida. Use pendente, andamento, analise ou concluida.",
        TAREFA_NAO_CONCLUIDA: "Só tarefas concluídas têm data de conclusão para corrigir.",
        DATA_CONCLUSAO_FUTURA: "A data de conclusão (dataConclusao) não pode ser no futuro.",
        DATA_CONCLUSAO_ANTES_DO_INICIO: "A data de conclusão (dataConclusao) não pode ser anterior ao início da tarefa.",
        RESPONSAVEL_ITEM_INVALIDO: "O responsável do item (codigoResponsavel) deve ser o código da pessoa (texto) ou null.",
        ITEM_CHECKLIST_REPETIDO: "O item do checklist (codigo) aparece mais de uma vez.",
        RESPONSAVEL_ITEM_FORA_DA_TAREFA: "O responsável do item (codigoResponsavel) precisa ser um dos responsáveis pela tarefa.",
        FEITO_INVALIDO: "O campo feito deve ser verdadeiro ou falso.",
        ITEM_NAO_ENCONTRADO: "Item do checklist não encontrado.",
        SEM_PERMISSAO_MOVER: "Só o responsável pela tarefa, o líder do projeto e a gestão podem mover a tarefa.",
        SO_QUEM_APROVA: "Só o líder do projeto ou a gestão de projetos aprovam a tarefa em análise.",
        SO_QUEM_APROVA_REABRE: "Só o líder do projeto ou a gestão de projetos reabrem uma tarefa concluída.",
    },

    REUNIAO: {
        TITULO_OBRIGATORIO: "Informe o título da reunião.",
        TITULO_LONGO: "O título da reunião deve ter no máximo 200 caracteres.",
        DESCRICAO_LONGA: "A descrição da reunião deve ter no máximo 5.000 caracteres.",
        DATA_INVALIDA: "Data da reunião inválida. Use AAAA-MM-DD.",
        HORA_INVALIDA: "Hora da reunião inválida. Use HH:MM (por exemplo, 14:00).",
        DURACAO_INVALIDA: "A duração da reunião (duracaoMinutos) deve ser um número inteiro de 5 a 720 minutos.",
        LOCAL_LONGO: "O local da reunião deve ter no máximo 300 caracteres.",
        SEM_CRIADOR: "A reunião precisa de quem a criou.",
        MUITOS_PARTICIPANTES: "Uma reunião pode ter no máximo 100 participantes.",
        PARTICIPANTES_INVALIDOS: "Envie `participantes` como uma lista de códigos de pessoas.",
        PARTICIPANTE_INVALIDO: "Participante inválido: só pessoas ativas na EJ podem ser convidadas.",
        NAO_ENCONTRADA: "Reunião não encontrada.",
        SEM_PERMISSAO: "Só quem criou a reunião ou a gestão pode alterá-la ou excluí-la.",
        GOOGLE_ESTADO_INVALIDO: "Situação no Google Agenda (googleEstado) inválida: use nunca, em_dia ou pendente.",
    },

    AGENDA: {
        PERIODO_INVALIDO: "Período inválido. Envie de e ate como AAAA-MM-DD, com ate depois de de e no máximo 62 dias.",
        OUTRA_PESSOA: "Só a gestão pode ver a agenda de outra pessoa.",
        PESSOA_NAO_ENCONTRADA: "Pessoa não encontrada.",
    },

    PAUSA: {
        NOME_INVALIDO: "O nome (nome) da pausa ou feriado deve ter de 1 a 80 caracteres.",
        TIPO_INVALIDO: "O tipo (tipo) deve ser feriado ou pausa.",
        FIM_ANTES_DO_INICIO: (nome: string) => `O fim (fim) de "${nome}" não pode ser antes do início (inicio).`,
        CODIGO_INVALIDO: "O código (codigo) da pausa deve ser um UUID válido.",
        CODIGO_REPETIDO: "Há pausas com o mesmo código (codigo) na lista.",
        LISTA_INVALIDA: "A lista de pausas (pausas) deve ser uma lista de objetos com nome, tipo, inicio e fim.",
    },

    AVISOS: {
        LIMITE_SOBRECARGA_INVALIDO: "O limite de sobrecarga precisa ser um número inteiro de 1 a 99.",
        CODIGOS_INVALIDOS: "Os códigos (codigos) devem ser uma lista de textos.",
    },

    CERTIFICADO: {
        SEM_PERMISSAO_CONFIG: "Você não tem permissão para configurar o certificado.",
        NOME_INVALIDO: "O nome do professor orientador (orientadorNome) é obrigatório e deve ter até 120 caracteres.",
        EMAIL_INVALIDO: "O e-mail do professor orientador (orientadorEmail) não é um e-mail válido.",
        SO_PRESIDENTE: "Só o presidente assina os certificados.",
        SENHA_INCORRETA: "Senha incorreta. Digite a sua senha de entrada no sistema para assinar.",
        SEM_ORIENTADOR:
            "O professor orientador ainda não foi informado em Configurações, aba Certificado. Preencha o nome e o e-mail antes de assinar.",
        CODIGO_LIMITE: "Este link já enviou o número máximo de códigos. Peça um link novo à presidência da Konvex Jr.",
        LOTE_VAZIO: "Este lote não tem ninguém para receber certificado (o projeto foi excluído?). Descarte o lote.",
        LOTE_NAO_AGUARDA: "Este lote não está mais aguardando esta assinatura. Recarregue a página.",
        LOTE_NAO_ENCONTRADO: "Lote de certificados não encontrado.",
        NAO_ENCONTRADO: "Certificado não encontrado.",
        LINK_INVALIDO: "Este link de assinatura não vale mais. Peça ao presidente da Konvex Jr um link novo.",
        CODIGO_RECENTE: "Um código acabou de ser enviado. Espere um minuto para pedir outro.",
        CODIGO_INVALIDO: "Código incorreto.",
        CODIGO_EXPIRADO: "O código venceu ou teve tentativas demais. Peça um código novo.",
        EMAIL_FALHOU: "Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.",
    },

    RELATORIOS: {
        SEM_PERMISSAO: "Você não tem permissão para ver os relatórios de contribuição, alocação e resumo.",
        PERIODO_INVALIDO:
            "Período inválido. Envie de e ate como AAAA-MM-DD (datas que existem), com ate igual ou depois de de e no máximo 5 anos.",
        ANO_INVALIDO: (ateAno: number) => `O ano (ano) deve ser um número de 2020 a ${ateAno}.`,
        MEDIDA_INVALIDA: "A medida (medida) deve ser concluidas ou projetos.",
        AGRUPAR_INVALIDO: (valor: string) => `O agrupamento (agrupar) "${valor}" não existe. Use area ou projeto.`,
        CLASSE_INVALIDA: (valor: string) => `A classe de projeto (classe) "${valor}" não existe.`,
    },

    OCUPACAO: {
        PERIODO_INVALIDO: (campo: "de" | "ate" | "periodo") =>
            campo === "periodo"
                ? "O fim do período (ate) não pode ser antes do início (de)."
                : `A data (${campo}) deve existir e estar no formato AAAA-MM-DD.`,
    },

    REQUISITO: {
        TIPO_INVALIDO: (tipo: string) =>
            `O tipo de requisito "${tipo}" é inválido. Use RF (funcional), RNF (não funcional), RN (regra de negócio) ou AC (critério de aceite).`,
        TEXTO_INVALIDO: "O texto do requisito é obrigatório e deve ter no máximo 1000 caracteres.",
        NAO_ENCONTRADO: "Requisito não encontrado neste projeto.",
        LISTA_INVALIDA: "Envie os requisitos como { tipo, textos }, com textos numa lista de texto.",
        VAZIOS: "Escreva o texto de pelo menos um requisito.",
        DEMAIS: (max: number) => `Crie no máximo ${max} requisitos de uma vez.`,
        EM_USO: (total: number, naLixeira: number) => {
            const tarefas = (n: number) => `${n} ${n === 1 ? "tarefa" : "tarefas"}`;
            if (naLixeira === 0) return `Este requisito está ligado a ${tarefas(total)}. Tire a ligação nas tarefas antes de excluir.`;
            const lixeira = naLixeira === 1 ? "1 delas está na lixeira" : `${naLixeira} delas estão na lixeira`;
            if (naLixeira === total)
                return `Este requisito está ligado a ${tarefas(total)} na lixeira do projeto. Restaure e tire a ligação, ou esvazie a lixeira, antes de excluir.`;
            return `Este requisito está ligado a ${tarefas(total)} (${lixeira}). Tire a ligação nas tarefas e restaure ou esvazie a lixeira antes de excluir.`;
        },
        SEM_PERMISSAO: "Só o líder do projeto e a gestão editam os requisitos.",
        EM_USO_AGORA: "Este requisito acabou de ser ligado a uma tarefa. Recarregue a página para conferir.",
    },
    FASE: {
        NOME_INVALIDO: (nome: string) =>
            nome
                ? `O nome da fase "${nome}" deve ter de 1 a 80 caracteres.`
                : "O nome da fase é obrigatório e deve ter de 1 a 80 caracteres.",
        ENTREGA_LONGA: (nome: string) => `A entrega da fase "${nome}" deve ter no máximo 300 caracteres.`,
        COR_INVALIDA: (nome: string) =>
            `A cor da fase "${nome}" é inválida. Use cinza, azul, verde, amarelo, laranja, vermelho, roxo ou rosa.`,
        GERAL_SEM_FASES: "O projeto geral da área não tem cronograma nem fases.",
        CRONOGRAMA_MUDOU: "O cronograma mudou desde que você abriu. Recarregue e tente de novo.",
        FASES_INVALIDAS: "Envie as fases como lista de objetos { codigo?, nome, entrega?, cor }.",
        NOME_REPETIDO: (nome: string) => `Já existe uma fase chamada "${nome}" neste projeto. Os nomes não podem se repetir.`,
        SEM_PERMISSAO: "Só o líder do projeto e a gestão editam as fases.",
    },

    COLUNA: {
        NOME_INVALIDO: (nome: string) =>
            nome
                ? `O nome da coluna "${nome}" deve ter de 1 a 40 caracteres.`
                : "O nome da coluna é obrigatório e deve ter de 1 a 40 caracteres.",
        COR_INVALIDA: (nome: string) =>
            `A cor da coluna "${nome}" é inválida. Use cinza, azul, verde, amarelo, laranja, vermelho, roxo ou rosa.`,
        PAPEL_INVALIDO: (nome: string) => `O papel da coluna "${nome}" é inválido. Use entrada, meio, analise ou concluida.`,
        FIXA: (nome: string) =>
            `A coluna "${nome}" é fixa (em análise ou concluída): dá para mudar o nome e a cor, mas não excluir nem trocar o papel.`,
        FIXA_NOVA: "Não dá para criar outra coluna em análise ou concluída: o quadro já tem as duas.",
        DESTINO_FIXO: (nome: string) =>
            `As tarefas da coluna "${nome}" só podem ir para a entrada ou uma coluna comum (concluir passa pela aprovação).`,
        QUANTIDADE_INVALIDA: (quantidade: number) => `O projeto deve ter de 3 a 12 colunas (recebeu ${quantidade}).`,
        NOME_REPETIDO: (nome: string) =>
            `Já existe uma coluna chamada "${nome}" neste projeto (maiúsculas e minúsculas contam como iguais).`,
        ENTRADA_UNICA: "O projeto deve ter exatamente uma coluna de entrada.",
        CONCLUIDA_UNICA: "O projeto deve ter exatamente uma coluna concluída.",
        ANALISE_UNICA: "O projeto deve ter exatamente uma coluna de análise (Em análise).",
        ANALISE_FORA_DO_LUGAR: (nome: string) => `A coluna "${nome}" (em análise) deve ficar logo antes da coluna concluída.`,
        COLUNAS_INVALIDAS:
            "As colunas (colunas) devem ser uma lista de objetos { codigo?, nome, cor, papel } e os destinos (destinos), se enviados, um objeto { codigoDaColunaExcluida: codigoDoDestino }.",
        NAO_EXISTE_MAIS: "A coluna não existe mais neste projeto. Recarregue o quadro.",
        CODIGO_REPETIDO: (codigo: string) => `A coluna "${codigo}" aparece mais de uma vez na lista.`,
        DESTINO_OBRIGATORIO: (nome: string, tarefas: number) =>
            `A coluna "${nome}" tem ${tarefas} ${tarefas === 1 ? "tarefa" : "tarefas"}: informe em destinos para qual coluna elas vão.`,
        DESTINO_INVALIDO: (nome: string) => `O destino da coluna "${nome}" deve ser uma coluna do projeto que continua existindo.`,
        QUADRO_MUDOU: "O quadro mudou enquanto você editava. Recarregue e tente de novo.",
        SEM_PERMISSAO: "Só o líder do projeto e a gestão podem fazer isso.",
    },

    BIBLIOTECA: {
        TITULO_OBRIGATORIO: "O título do item é obrigatório.",
        TITULO_LONGO: "O título do item deve ter no máximo 160 caracteres.",
        CONTEUDO_LONGO: "O conteúdo do item deve ter no máximo 50.000 caracteres.",
        MUITAS_TAGS: "Use no máximo 10 tags, com até 40 caracteres cada.",
        MUITOS_LINKS: "Use no máximo 10 links.",
        SIGILO_INVALIDO: "Sigilo inválido. Use todos, gestao, projeto ou diretoria.",
        PROJETO_OBRIGATORIO: "O sigilo projeto exige um projeto ligado ao item.",
        NAO_ENCONTRADO: "Item não encontrado.",
        SEM_PERMISSAO: "Só quem cadastrou o item ou a gestão pode alterá-lo ou excluí-lo.",
        SIGILO_SEM_PERMISSAO: "Só a gestão pode usar o sigilo gestão.",
        SIGILO_DIRETORIA_SEM_PERMISSAO: 'Só quem tem a permissão "Vê dados do cliente e contratos" usa o sigilo "Só diretoria".',
        PROJETO_SEM_PERMISSAO: "Você só pode ligar o item a projetos de que participa ou participou.",
    },

    CAPACITACAO: {
        TITULO_OBRIGATORIO: "O título da capacitação é obrigatório.",
        TITULO_LONGO: "O título da capacitação deve ter no máximo 200 caracteres.",
        DESCRICAO_LONGA: "A descrição da capacitação deve ter no máximo 10.000 caracteres.",
        DATA_INVALIDA: "Informe uma data válida para a capacitação (AAAA-MM-DD).",
        HORA_INVALIDA: "Informe a hora de início no formato HH:mm (ex.: 18:30).",
        DURACAO_INVALIDA: "A duração deve ser em horas, de 0,5 a 24 (ex.: 1,5).",
        VAGAS_INVALIDAS: "O número de vagas deve ser um inteiro de 1 a 500.",
        VAGAS_MENOR_QUE_INSCRITOS: "Já há mais inscritos do que esse número de vagas. Informe pelo menos o total de inscritos.",
        TIPO_INVALIDO: "Tipo de capacitação inválido. Use computacao, eletrica ou mecanica.",
        SALA_OBRIGATORIA: "Informe a sala ou o local da capacitação.",
        SALA_LONGA: "A sala ou o local deve ter no máximo 60 caracteres.",
        INSTRUTOR_OBRIGATORIO: "Escolha quem vai ministrar a capacitação.",
        INSTRUTOR_INVALIDO: "O instrutor escolhido não existe ou não está ativo.",
        NAO_ENCONTRADA: "Capacitação não encontrada.",
        SEM_PERMISSAO: "Só diretores e gerentes podem criar, editar ou excluir capacitações e marcar presença.",
        JA_INSCRITO: "Você já está inscrito nesta capacitação.",
        LOTADA: "Não há mais vagas nesta capacitação.",
        JA_COMECOU: "Esta capacitação já começou; inscrição e cancelamento não são mais possíveis.",
        NAO_INSCRITO: "Esta pessoa não está inscrita nesta capacitação.",
        PESSOA_INATIVA: "Só pessoas ativas podem se inscrever.",
        PRESENCA_ANTES: "A presença só pode ser marcada depois que a capacitação começar.",
        PRESENCA_FORA_DOS_INSCRITOS: "Só é possível marcar presença de quem está inscrito.",
        CHAMADA_SEM_PERMISSAO: "Só a gestão e quem ministra a capacitação podem fazer a chamada.",
        NOTA_INVALIDA: "A nota deve ser um número inteiro de 1 a 5.",
        COMENTARIO_LONGO: "Cada comentário da avaliação deve ter no máximo 2.000 caracteres.",
        AVALIAR_SEM_PRESENCA: "Só quem compareceu pode avaliar. Quem ministra ou a gestão marca a presença depois do início.",
        AVALIAR_ANTES: "A capacitação só pode ser avaliada depois de começar.",
        FEEDBACKS_SEM_PERMISSAO: "As avaliações individuais ficam visíveis só para a gestão e para quem ministrou.",
    },

    ANEXO: {
        DONO_INVALIDO: "Anexo só pode ser de um item da Biblioteca, de uma capacitação ou de uma tarefa.",
        NOME_OBRIGATORIO: "Informe o nome do arquivo.",
        NOME_LONGO: "O nome do arquivo deve ter no máximo 255 caracteres.",
        TIPO_NAO_ACEITO:
            "Tipo de arquivo não aceito. Envie PDF, Word, Excel, PowerPoint, OpenDocument, CSV, TXT, MD, imagem (PNG, JPG, WEBP, GIF) ou ZIP.",
        VAZIO: "O arquivo está vazio.",
        GRANDE_DEMAIS: "O arquivo passa de 20 MB, o tamanho máximo.",
        NAO_ENCONTRADO: "Anexo não encontrado.",
        ARQUIVO_SUMIU: "O arquivo deste anexo não foi encontrado no servidor. Avise a gestão.",
        SEM_PERMISSAO_CAPACITACAO: "Só diretores e gerentes podem anexar ou excluir material das capacitações.",
        SEM_PERMISSAO_TAREFA_PROJETO: "Só a equipe atual do projeto anexa arquivos nas tarefas.",
        SO_OS_PROPRIOS: "Você só pode excluir os arquivos que enviou.",
    },

    FOTO: {
        FORMATO_INVALIDO: "A foto tem que ser uma imagem JPEG, PNG ou WebP.",
        GRANDE_DEMAIS: "A foto pode ter até 300 KB.",
        NOME_INVALIDO: "Nome de foto inválido.",
        NAO_ENCONTRADA: "Foto não encontrada.",
    },

    GOOGLE: {
        INDISPONIVEL: "A ligação com o Google Agenda não está ativa neste servidor. Avise a gestão.",
    },

    GERAL: {
        ERRO_INTERNO: "Ocorreu um erro interno.",
        RECURSO_NAO_ENCONTRADO: "Recurso não encontrado.",
    },
} as const;
