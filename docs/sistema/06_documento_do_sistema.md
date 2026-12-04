# Documento do sistema: módulos, regras e quem vê e faz o quê (14/11/2026)

> **Sessão 17 (Biblioteca):** este documento descreve o sistema com a Biblioteca, implementada na branch `feat/biblioteca`.

> Um lugar só para entender o ERP da Konvex como ele está em produção. Junta o que estava espalhado no `docs/GUIA_DE_USO.md` e nos docs 02 a 04 desta pasta, e foi conferido no código (ADR-009: o código é a referência).
>
> - Para as pessoas que usam o sistema: `docs/GUIA_DE_USO.md`.
> - Tabelas e colunas: [04_modelo_de_dados.md](04_modelo_de_dados.md). Camadas e infraestrutura: [03_arquitetura.md](03_arquitetura.md).
> - **Mudou uma permissão ou regra de acesso? Atualize a seção 3 deste arquivo no mesmo PR.**

## 1. Como o acesso funciona

### Cargos e permissões (sessão 31a)
Não há mais perfil fixo (diretor/gerente/membro). **O que cada pessoa pode vem do cargo** dos seus períodos abertos nas áreas (desde a 32a, um cargo por área; ver "Sessão 32a" abaixo):

- Cada cargo tem uma **posição** (1 = presidente; menor = mais alto; vários cargos podem dividir a posição, como os gerentes) e a **lista de permissões** do catálogo (`source/shared/seguranca/catalogoPermissoes.ts`, 30 ações com rótulo e grupo (32a: `tarefas.aprovar`)).
- Quem não tem cargo recebe o conjunto **"Sem cargo"**; quem tem status **Trainee** recebe o conjunto **"Trainee"** (mesmo que tenha cargo). Fora da EJ: nada.
- O cargo do **presidente** (posição 1) sempre pode tudo, fica sempre na posição 1, ativo e com alguém num período aberto (`PRESIDENTE_VAGO`).
- A gestão muda tudo na **grade** de Configurações → Permissões (`GET/PUT /permissoes`, `GerirPermissoes`), com a **hierarquia** (`hierarquia.ts`): cada um só altera cargos **abaixo** do seu, só liga permissões que ele mesmo tem, só dá a outra pessoa cargo abaixo do seu e só gere pessoas cujo cargo está abaixo do seu. O próprio cadastro e os próprios períodos, só o presidente altera. Só o presidente mexe nos diretores (decisão do usuário, 26/11).
- As permissões são lidas do banco **a cada requisição** (`permissoesEfetivas.ts`, chamado pelo `AuthExpress`): mudar a grade vale no clique seguinte.

Padrões da migração 030 (cada cargo recebeu as permissões do perfil mais baixo de quem o ocupava): **diretor** = todas; **gerente** = todas menos abrir todos os projetos, excluir projeto, dados do cliente, liderar todas as áreas, Configurações e Permissões (gerente abre só os projetos **da área do seu cargo**); **membro / Sem cargo** = ver Projetos, Tarefas, agenda e Capacitações, liderar projeto, criar reunião e usar a Biblioteca; **Trainee** = o do membro sem liderar e sem Biblioteca. Nas tabelas da seção 3, as colunas Diretor / Gerente / Membro são esses padrões.

**Sessão 32a: cargos genéricos e um cargo por área.** Os cargos são quatro: Presidente (posição 1), Diretor (2), Gerente (3) e Assessor (4); o cargo fica no período, então "Gerente" em Marketing é o gerente de Marketing (a migração 032 juntou os cargos antigos no genérico da mesma posição). A pessoa tem **um cargo por área** e pode ter cargos em áreas diferentes (a regra antiga de um cargo por pessoa saiu; dois períodos na mesma área ao mesmo tempo seguem barrados por `PERIODO_SOBREPOSTO`).
- **Todos estão sempre em Projetos** (área marcada `areas.obrigatoria`) ou numa subárea dela. Pessoa nova nasce com período de Assessor em Projetos (`CriarUsuario`); encerrar ou excluir o último período na árvore de Projetos de quem está na EJ = 400 `PERIODO_AREA_OBRIGATORIA`. A área obrigatória não pode ser desativada nem ficar abaixo de outra (400 `AREA_OBRIGATORIA_FIXA`).
- **Em projetos e tarefas vale o cargo em Projetos** (`cargoEmProjetos`, `cargoNosProjetos()`): as permissões dos grupos Projetos e Tarefas da grade vêm dele (quem não é Gerente ou Diretor ali tem as de Assessor), e ele decide `projetos.abrirDaArea` e o nível na hierarquia das tarefas. **As demais permissões e a hierarquia de pessoas vêm do cargo mais alto.** O presidente pode tudo.
- **Cargo que aparece** (`cargoExibido`): Diretor ou Gerente em qualquer área (o mais alto); senão Assessor de área fora de Projetos; senão "Assessor · Projetos".

**Trainee** (status `Trainee`, sessão 20) tem login. O status vem do banco a cada requisição. Trainee é **só a etapa de entrada**: mudar o status **para** Trainee é 400 `STATUS_TRAINEE_SO_NA_ENTRADA` (`AlterarStatusPessoa`).

### Duas camadas de permissão
1. **Ações do catálogo, pelo cargo.** As rotas checam a ação, nunca o cargo (`exigirPermissao` e `temPermissao` em `permissoes.ts`, que leem `usuario.permissoes`).
2. **Regras por item.** Para o que depende da relação da pessoa com o item (autor, responsável, líder, participante, equipe, instrutor), há uma regra por módulo em `source/shared/seguranca/`; essas ficam fixas no código (decisão do usuário, 26/11):

| Arquivo | Decide |
|---|---|
| `visibilidadeProjetos.ts` | Quem abre cada projeto (`acessoAoProjeto`, `exigirAcessoCompleto`, `exigirNaoSeTrancar`) |
| `regrasTarefa.ts` | Ver, organizar, editar, mudar status e comentar em cada tarefa (`papelNoProjeto`, `regrasTarefa`) |
| `regrasBiblioteca.ts` | Quem lê e quem altera um item da Biblioteca, e quem pode usar sigilo e projeto (`podeVerItem`, `podeAlterarItem`, `exigirPodeUsarSigiloEProjeto`) |
| `regrasCapacitacao.ts` | Gestão de capacitações e acesso às avaliações (`podeGerirCapacitacoes`, `acessoAosFeedbacks`) |
| `hierarquia.ts` | Quem mexe em quais cargos, pessoas e períodos |

### Detalhes que valem para tudo
- Permissões e cargo são lidos do banco **a cada requisição**, não do token. Pessoa sem lista de permissões recebe nada (na dúvida, nega).
- 401 sem login, 403 sem permissão. Itens que a pessoa nem pode saber que existem respondem **404**: item da Biblioteca que ela não lê, tarefa de projeto que ela não abre, anexo de item que ela não lê. O projeto em si não some: quem não vê completo recebe só o cartão (nome, tipo, área do interno, situação, líder e equipe atual); as demais rotas do projeto respondem 403 `PROJETO_SEM_ACESSO`.
- A API devolve booleanos por item (`podeAlterar`, `podeGerir`, `podeInscrever`…) e a tela obedece. O menu vem de `GET /auth/permissoes`, montado por `menuDoUsuario` em `source/modulos/registro.ts`; o `Layout` do frontend só abre telas que vieram no menu.
- Login: 5 falhas bloqueiam aquele e-mail naquele IP, e 30 falhas bloqueiam o IP inteiro, por 15 minutos (429; `limiteTentativas.ts`, limites em `LoginUsuario.ts`). Sessão: JWT de 15 min + refresh de 7 dias.

## 2. Módulos e regras de negócio

Os módulos estão registrados em `source/modulos/registro.ts` (rotas, ações do catálogo e itens de menu). Ordem do menu: Dashboard, Tarefas, Projetos, Capacitações, Biblioteca, Visão Estratégica, Simular precificação, Pessoas, Configurações, Meu perfil.

### Pessoas (`/usuarios`, `/auth/*`, `/fotos`)
- A gestão cadastra, edita, muda o status e **reenvia o link de senha**; ninguém vê nem define a senha de outra pessoa (`PUT /usuarios/:codigo/senha` saiu na 25a). Criar, editar ou promover **diretor** exige também `pessoas.gerirDiretores` (`exigirPodeGerirPerfil`).
- **Conta e senha (sessão 25a, migração 021):** a pessoa nasce sem senha e recebe um **convite** por e-mail (`POST /usuarios`; reenvio em `POST /usuarios/:codigo/link-senha`, que vira redefinição quando já há senha). Quem cria a senha é ela, pelo link (`GET/POST /auth/link-senha/:token`, público).
  - Link: token aleatório guardado só como hash, **uso único**, convite 72 h e redefinição 1 h. Link novo do mesmo tipo invalida os anteriores; usar um link invalida todos os da pessoa e revoga as sessões. O link vai só por e-mail: nunca na resposta da API nem em log de produção (`GerirLinkSenha`, `EnvioEmail*`).
  - `POST /auth/esqueci-senha` (público, com limite por IP) responde sempre a mesma mensagem, 200, exista ou não o e-mail.
  - Regra da senha nova (link e `PUT /auth/senha`): 8+ caracteres, maiúscula, número e caractere especial. O login não confere (senhas antigas entram).
  - E-mail de pessoa nova ou alterado tem de terminar em `@${EMAIL_DOMINIO}` (sem a variável, não confere).
  - "Manter conectado": cookie `konvex_lembrar` (`HttpOnly`, `SameSite=Strict`, `Secure` em produção, caminho `COOKIE_CAMINHO`), 15 dias do login, sem renovar o prazo. `POST /auth/retomar` troca o cookie por sessão nova e cookie novo; reapresentar um cookie (ou refresh) já girado encerra todas as sessões da pessoa (duas chamadas simultâneas com o mesmo token também, `girar` devolve se marcou); token revogado por logout, troca de senha, link de senha ou inativação só recebe 401 (coluna `refresh_tokens.girado`, migração 021).
- Ninguém altera o próprio papel nem o próprio status, nem inativa a própria conta.
- **Sessão 25b (migração 022):** o status **Alumni deixou de existir** (a 022 converteu em Inativo com `motivo_saida = 'Alumni'`); só `ativo`, `trainee`, `inativo`. **Motivo da saída**: obrigatório ao mudar **para** Inativo (`PATCH /usuarios/:codigo/status` e `DELETE`; 400 `MOTIVO_SAIDA_OBRIGATORIO`, até 500 caracteres, `MOTIVO_SAIDA_LONGO`); Inativo para Inativo (corrigir a data) não pede de novo; voltar a Ativo apaga motivo e data; sem motivo aparece "Não informado". **Fim do trainee** (`fim_trainee`): gravado com a data de hoje na troca Trainee para Ativo; só a gestão o edita (`PUT /usuarios/:codigo`, `exigirPodeGerirPerfil`), nunca a própria pessoa; não antes da entrada nem no futuro. **E-mail pessoal** (opcional, até 254, `EMAIL_PESSOAL_INVALIDO`): visível a todos; edita a própria pessoa (`PUT /auth/perfil`) ou a gestão. **Curso** (só os quatro cursos: Análise e Desenvolvimento de Sistemas (desde a migração 028), Ciência da Computação, Engenharia Elétrica e Engenharia Mecânica; obrigatório na criação) e **telefone** (10 ou 11 dígitos, `TELEFONE_INVALIDO`) são conferidos **só quando o campo muda**: pessoa antiga com valor fora da regra edita outros campos normalmente; editam a pessoa e a gestão. **Ingresso na faculdade** (`ingresso`, `AAAA/1` ou `AAAA/2`, de 2000 até o semestre atual, `INGRESSO_INVALIDO`; substitui o semestre, que saiu; também só conferido quando muda). **Perfil obrigatório**: curso, telefone, e-mail pessoal, ingresso e data de nascimento; a API devolve `pendenciasPerfil` (lista de campos faltando, `[]` para inativo) em `GET /auth/me`, `PUT /auth/perfil`, login, retomar e criar senha, e a **tela** bloqueia até completar (o back só informa, não bloqueia rotas).
- Criar pessoa: o status inicial é Ativo ou Trainee (`STATUS_INICIAL_INVALIDO` nos outros casos). Trainee com papel diferente de membro é 400 (`TRAINEE_SO_MEMBRO`), na criação e na edição.
- Ninguém é excluído (ADR-006): `DELETE /usuarios/:codigo` só muda o status para Inativo (o corpo traz `motivoSaida`). Quando alguém sai, as participações em projetos são encerradas e o histórico fica.
- **Áreas e cargos por período** (sessão 23a, migração 017): a pessoa pode estar em várias áreas ao mesmo tempo, cada uma com um cargo opcional e um período `[início, fim)` (fim vazio = atual). A pessoa não grava mais área nem cargo; as "áreas atuais" (`areas` na resposta) são os períodos em aberto. Se uma tela antiga ainda mandar `codigoArea` ou `codigoCargo` no `PUT /usuarios/:codigo`, os campos são ignorados.
  - A gestão lança, corrige e exclui períodos em `/usuarios/:codigo/periodos` (mesma regra de editar a pessoa: `exigirPodeGerirPerfil`; ninguém altera os próprios períodos, exceto o diretor). Todos os logados leem.
  - Regras (400 com código): nenhuma data no futuro (`INICIO_NO_FUTURO`, `FIM_NO_FUTURO`); fim depois do início (`FIM_NAO_DEPOIS_DO_INICIO`); dois períodos da mesma pessoa na mesma área não se sobrepõem (`PERIODO_SOBREPOSTO`, garantido também pelo banco em gravações simultâneas); só área e cargo ativos ao escolher (`AREA_INATIVA`, `CARGO_INATIVO`; corrigir só as datas de um período antigo com área desativada continua permitido); período em aberto só para quem está na EJ (`PESSOA_FORA_DA_EJ`); fim não passa da saída da pessoa (`FIM_DEPOIS_DA_SAIDA`).
  - Quem sai da EJ (Inativo) tem os períodos em aberto **sempre** encerrados na data de saída, mesmo quando a gestão escolhe manter as participações nos projetos. Quem volta a Ativo não reabre nada: a gestão lança um período novo.
- Cada pessoa edita no próprio perfil só contato e apresentação: nome de exibição, telefone, e-mail pessoal, LinkedIn, GitHub, curso, ingresso na faculdade, data de entrada na EJ (desde 25/11; não no futuro, 400 `ENTRADA_NO_FUTURO`, conferida só quando muda) e bio (`PUT /auth/perfil`). Períodos de área e cargo seguem com a gestão. E troca a própria senha e a própria foto.
- **Data de nascimento e aniversário (sessão 34a, migração 037):** `usuarios.nascimento` é obrigatório para quem tem login: entra em `pendenciasPerfil` (`nascimento`), e a tela leva a "Complete seu perfil". Regra (`nascimentoValido`, conferida só quando muda): data no passado, de 14 a 100 anos completos (400 `NASCIMENTO_INVALIDO`); ninguém apaga uma data já gravada, nem a gestão (400 `NASCIMENTO_OBRIGATORIO`); a gestão pode criar a pessoa sem a data. Quem recebe a data inteira (`nascimento`, `AAAA-MM-DD`): a própria pessoa (`/auth/me`, login, `PUT /auth/perfil`) e quem gere o cadastro dela (`GET /usuarios`, `GET /usuarios/:codigo`, respostas de gravação). Os demais recebem só `usuario.aniversario` (`MM-DD`) em `GET /usuarios/:codigo/perfil`; nunca o ano nem a idade (`Usuario.toJSON` não leva o nascimento; só `comNascimento`).
  - `GET /aniversariantes/hoje` (todo logado): `{ dia, visto, pessoas }` com as pessoas ativas na EJ que fazem aniversário hoje no fuso de São Paulo (29/02 comemora em 28/02 nos anos não bissextos). `POST /aniversariantes/visto` grava o dia em `usuarios.parabens_visto_em` de quem chama (a tela de parabéns aparece uma vez por dia, em qualquer aparelho).
- **Pedidos de período (sessão 34a, migração 037):** a própria pessoa pede a inclusão de um período **já encerrado** de área e cargo; o pedido mora em `pedidos_periodo`, tabela que nada mais lê, e por isso **não conta como período** (permissões, equipe do geral, liderança, cargo exibido) enquanto não é aprovado.
  - Rotas em `/usuarios/:codigo/pedidos-periodo` (`GerirPedidosPeriodo`): `GET` (a própria pessoa e quem gere o cadastro dela; pendentes e recusados dos últimos 30 dias), `POST` e `DELETE /:pedido` (só a própria pessoa; cancelar apaga o pedido), `POST /:pedido/aprovar` e `/recusar` (`{ motivo }` obrigatório, até 500 caracteres).
  - Regras do pedido: fim obrigatório e até hoje (400 `PEDIDO_SO_PASSADO`), fim depois do início, área e cargo ativos; não cruza com período real da pessoa na mesma área nem com outro pedido pendente dela na mesma área (409 `PEDIDO_SOBREPOSTO`); até 20 pendentes por pessoa (400 `PEDIDO_LIMITE`).
  - Quem decide (`podeDecidirPedido`): quem gere a pessoa (`exigirGerirPessoa`) e, com cargo no pedido, está acima desse cargo (`exigirDarCargo`). Aprovar trava o pedido e cria o período pelo `GerirPeriodosArea`, na mesma transação; se o período já não cabe, 409 com o código da regra e o pedido segue pendente. Pedido já decidido, cancelado ou inexistente: 409 `PEDIDO_JA_DECIDIDO`. O perfil traz `podePedirPeriodo` (a própria pessoa que não gere os próprios períodos) e cada pedido traz `podeDecidir`.
  - Avisos, na mesma transação e só no sininho (sem e-mail): `periodo_para_aprovar` para quem pode decidir; `periodo_aprovado` ou `periodo_recusado` para quem pediu. Decidir ou cancelar apaga os `periodo_para_aprovar` do pedido.
- **Foto de perfil:** cada pessoa envia, troca e remove a própria foto (`PUT` e `DELETE /auth/foto`). O navegador recorta em quadrado e manda 256×256 em WebP (ou JPEG no Safari e no iPhone); o backend aceita JPEG, PNG ou WebP (confere a assinatura) de até 300 KB e regrava sempre em WebP 256×256 (`sharp`), sem metadados. O arquivo fica em `anexos/fotos/` com nome UUID e é servido em `GET /fotos/:arquivo`, **sem login** (nome impossível de adivinhar, cache longo). Trocar ou remover apaga o arquivo antigo; inativar a pessoa não mexe na foto (ninguém é excluído). Onde aparecem as iniciais, aparece a foto, se houver.
- **Links do perfil:** GitHub e LinkedIn aparecem como cartões com o logo oficial. O link do calendário saiu na sessão 34b (migração 038 apaga `usuarios.calendario_url`); o cartão "Google Agenda" do Meu perfil o substitui (conexão, só da própria pessoa).
- **Tecnologias saíram** (18/11, migração 016): sem tabelas, sem campo e sem tela. Se o corpo do `PUT /auth/perfil` ainda trouxer `tecnologias`, é ignorado.
- Todos os logados consultam a lista de pessoas e os perfis (links e foto visíveis). No perfil de outra pessoa, o membro vê só os projetos que os dois compartilham (`ObterPerfilPessoa`).
- O perfil mostra projetos atuais e anteriores, os períodos nas áreas (abertos primeiro), capacitações e horas cumpridas (só com presença marcada). A resposta traz `podeGerirPeriodos` para a tela mostrar os botões.

### Configurações (`/areas`, `/cargos`, `/senioridades`)
- Só o diretor cria e edita áreas (hierárquicas, com subáreas), cargos e senioridades (`configuracoes.editar`). Todos os logados leem as listas (servem aos formulários).
- Área tem a opção **Projeto geral** (`temGeral`, desde a 24b, migração 020; padrão ligada). Desligar exclui o geral da área se ele não tem tarefas; com tarefas, 409 `GERAL_COM_TAREFAS` e nada muda. Religar cria um geral novo e vazio. Área sem geral não quebra listas nem ocupação.
- A área **Inovação** não dá mais nenhum direito especial (desde a sessão 17). É só uma área como as outras.
- Cargo tem a marca **"Lidera a área"** (`lideraArea`, desde a 23a). A migração 017 marcou os cargos cujo nome começa com "Gerente" ou "Diretor"; o diretor confere em Configurações.
- **Liderança de área (regra provisória; as lideranças da EJ vão decidir a definitiva, 18/11/2026):** lidera uma área quem tem o papel diretor do sistema, ou um período em aberto com cargo que lidera nessa área ou em alguma acima dela (subindo pela área pai). Fica toda em `source/shared/seguranca/liderancaArea.ts`. Na 23a ela só existe e é testada; quem a usa é a 23b (projeto geral e projetos internos).
- `valor_hora` da senioridade ainda é 0: a precificação pela API espera a diretoria definir as taxas.

### Projetos (`/projetos`)
- Todos veem **todos** os projetos na lista: completo ou só o **cartão** (sessão 27a). **Sessão 31a: todo projeto é fechado.** Abre por inteiro (`acessoAoProjeto` = `completo`) quem participa **ou participou** da equipe (quem saiu não perde o acesso), quem tem `projetos.abrirTodos`, quem tem `projetos.abrirDaArea` e o cargo em Projetos na área do projeto (só a própria área, sem subáreas; projeto sem área só abre para a equipe e quem abre todos) e o líder da área no projeto geral (desde a 32a, o geral abre só para quem tem período aberto na área). Os demais veem o cartão (`cartao: true`): `codigo`, `nome`, `tipo`, `area` (só de projeto interno), `status`, `lider`, `membros` (equipe atual: código, nome e foto) e `geralDaArea`. O projeto só tem **líder** (o campo responsável saiu na 27b); o líder pode ser escolhido já na criação (`codigoLider`: ativo na EJ, com `projetos.liderar`; entra na equipe junto). Quem cria precisa abrir o que cria (400 `SEM_ACESSO_AO_CRIAR`).
- A gestão cria e edita, muda a situação (Em andamento, Atenção, Bloqueado, Concluído, Arquivado), monta a equipe (função, alocação, entrada e saída) e escolhe o líder (`projetos.editar`). Um líder por projeto, escolhido na equipe.
- O sistema avisa quando a alocação de alguém passa de 100%.
- **Projeto sigiloso: saiu na sessão 31a** (migração 030 apaga `projetos.sigiloso`). Todo projeto passou a ser fechado pela regra acima. **Tarefas:** sem acesso completo, ninguém tem papel no projeto, nem a gestão (`papelNoProjeto`). Tarefa, comentários e anexos de projeto que a pessoa não abre respondem o mesmo 404 da tarefa inexistente.
- Só o diretor exclui projeto (`projetos.excluir`); excluir leva junto os itens da Biblioteca com sigilo "Equipe do projeto" (e os anexos deles); os itens de sigilo Todos ou Só gestão só perdem a ligação com o projeto. O recomendado é Arquivar.
- Ativos = Em andamento, Atenção e Bloqueado.
- **Clientes, classe e área (sessão 31b).** `clientes` é uma lista (até 10) de `{ nome, empresa, telefone, email }`; nome obrigatório, telefone de 10 a 13 dígitos, e-mail válido (400 dizendo qual cliente). Quem abre o projeto recebe nome e empresa; telefone e e-mail só com `clientes.ver`; mandar `clientes` no POST/PUT sem `clientes.ver` = 403. `codigoClasse` (tabela `classes_projeto`, editável em Configurações com `config.estrutura`) é obrigatório ao criar (400 `CLASSE_OBRIGATORIA`) e área é obrigatória no projeto de cliente ao criar (400 `AREA_OBRIGATORIA_CLIENTE`); na edição, as duas só são conferidas quando mudam. O cartão ganhou `progresso` (% de tarefas concluídas) e `classe` (nome). A busca acha pelo nome e pela empresa do cliente, nunca pelo telefone ou e-mail.
- **Projeto interno (sessão 23b).** `tipo` é `cliente` (padrão) ou `interno`; outro valor é 400 `TIPO_PROJETO_INVALIDO`. Interno sempre tem área (400 `AREA_OBRIGATORIA_INTERNO`). `GET /projetos?tipo=interno|cliente` filtra.
- **Projeto geral da área.** Um por área (`geralDaArea`), nome "Área geral", interno. Criado pelo sistema (migração 018 para as áreas existentes e `SalvarArea` para as novas); renomear a área renomeia o geral, inativar arquiva e reativar volta a Em andamento. A equipe e a liderança não são gravadas: vêm dos períodos da área e da `liderancaArea`. Editar, excluir, mudar status, acesso, equipe e líder do geral é 400 `PROJETO_GERAL_FIXO`; só `PUT /projetos/:codigo/colunas` segue valendo. As tarefas que eram avulsas moram nele.
- **Cronograma (sessão 33a).** `fases_projeto` (nome, cor, ordem, "o que fica pronto") por projeto; `GET /projetos/:codigo/fases` exige acesso completo; `PUT /projetos/:codigo/fases` grava a lista inteira numa transação (código fora do conjunto atual = 409 `CRONOGRAMA_MUDOU`; excluir fase solta as tarefas para "Sem fase") e é de quem organiza o quadro (líder e gestão, como `PUT /colunas`). No projeto geral, `PUT /fases` e `codigoFase` em tarefa respondem 400 `PROJETO_GERAL_FIXO`. A tarefa ganha `codigoFase`, `prontoQuando`, `horasEstimadas` e `dependeDe` (lista; mesmo projeto, sem ciclo; o `codigoDependencia` antigo ainda é aceito, null mantém). `prioridade` saiu (ignorada se chegar). Pausas e feriados: `GET /pausas` para todo logado, `PUT /config/pausas` com `config.estrutura`; dias cobertos por elas não são dias úteis.
- **Certificado (sessão 36).** Projeto que vira Concluído (`PATCH /projetos/:codigo/status` ou `PUT /projetos/:codigo`), não geral, com alguém na equipe e sem lote em andamento, abre um **lote** `aguardando_presidente` (`lotes_certificado`, um ativo por projeto pelo índice único parcial) e manda e-mail e aviso `certificados_para_assinar` a quem tem o cargo de posição 1. Voltar a um status ativo com o lote ainda `aguardando_presidente` o cancela (UPDATE condicional; arquivar não mexe no lote); concluir em paralelo não duplica (`ON CONFLICT DO NOTHING`). Lote sem ninguém (projeto excluído) não se assina (400 `LOTE_VAZIO`). O reenvio ao professor usa o nome e o e-mail da configuração atual. Cada link aceita até 10 pedidos de código (`CODIGO_LIMITE`; reenviar zera) e as rotas `POST /assinatura/*` aceitam 20 pedidos por IP em 15 minutos (429 `MUITAS_TENTATIVAS`). Excluir o projeto descarta o lote que ainda espera o presidente; os certificados já congelados seguem em `GET /certificados` (listados por `certificados.usuario_codigo`). Projeto criado já como Concluído também abre o lote. O presidente assina com a senha (`POST /certificados/lotes/:codigo/assinar`; lote travado `FOR UPDATE`, segunda assinatura = 409 `LOTE_NAO_AGUARDA`; sem professor configurado = 400 `CERTIFICADO_SEM_ORIENTADOR`): grava nome, data e IP, **congela** um certificado por pessoa em `certificados` (período, horas, destaques, código de validação e hash SHA-256) e manda ao professor um link de 30 dias (só o hash do token no banco). O professor, sem login, pede um código de 6 dígitos por e-mail (`POST /assinatura/:token/codigo`; 10 min, novo só 60 s depois) e assina (`POST /assinatura/:token/assinar`; 5 erros invalidam o código); o lote vira `assinado`, o link deixa de valer e cada pessoa ativa recebe e-mail e aviso `certificado_disponivel`. Cálculo: período = menor entrada e maior saída, limitados às datas do projeto, fim no máximo na última conclusão de tarefa; horas = soma das `horas_estimadas` das tarefas concluídas fora da lixeira em que a pessoa era responsável (sem horas conta 0, em `tarefasSemHoras`); até 5 títulos. `GET /validacao/:codigo` é público e só responde certificado de lote assinado. A 040 cria lotes `aguardando_presidente` para os projetos já concluídos que têm tarefa concluída com horas estimadas.
- **Requisitos (sessão 33b).** `requisitos_projeto` (tipo RF/RNF/RN/AC, número por tipo, texto até 1000) e `tarefa_requisitos` (mesmo projeto garantido por chave composta; requisito ligado não se apaga). `GET /projetos/:codigo/requisitos` exige acesso completo; `POST` (`{ tipo, textos }`, até 200), `PUT /:requisito` (só o texto) e `DELETE /:requisito` (ligado, mesmo na lixeira = 409 `REQUISITO_EM_USO`) são do líder e da gestão. A tarefa ganha `requisitos` (lista de códigos do projeto; 400 `REQUISITO_INVALIDO`). Feriados nacionais são calculados no front (fixos e móveis pela Páscoa) e somados às pausas cadastradas.

### Tarefas (`/tarefas`)
Toda tarefa tem **projeto** (sessão 23b). A tarefa avulsa (sem projeto, com categoria) acabou: a migração 018 levou as avulsas para o **projeto geral da área** da categoria, e `POST /tarefas` sem `codigoProjeto` responde 400 `PROJETO_OBRIGATORIO` para todos (antes da checagem de permissão); `categoria` no corpo ou na consulta é ignorada. Tarefas antigas ligadas a iniciativas perderam essa ligação (a migração 012 removeu a coluna).

**Projeto geral da área (sessão 23b).** Cada área tem um projeto interno geral. A equipe dele não é montada à mão: vem dos períodos **abertos** na área, com a **função = nome do cargo** do período (sessão 32a). **Desde a 32a o geral abre só para a área** (período aberto nela), quem lidera a área, `projetos.abrirTodos` e `projetos.abrirDaArea`; os demais veem o cartão. Como todos estão em Projetos, todos abrem o geral de Projetos. Quem tem cargo que lidera a área (`lideresDaArea`, regra de `liderancaArea.ts`) conta como **líder** do geral, mesmo com papel membro: vê tudo (`acessoAoProjeto` = `completo`), cria tarefa para qualquer pessoa da equipe, edita, move, exclui e organiza o quadro. Como não está na equipe, não entra como responsável (400 `RESPONSAVEL_FORA_DO_PROJETO`).

**Quadro por etapa (sessões 21 e 32a).** O quadro do projeto é por etapa, não por semana. Cada projeto tem de 3 a 12 colunas (tabela `colunas_projeto`); projeto novo nasce com A fazer, Fazendo, Em análise e Concluído.
- Cada coluna tem nome (1 a 40 caracteres, sem repetir no projeto, sem diferenciar maiúsculas), cor (`cinza`, `azul`, `verde`, `amarelo`, `laranja`, `vermelho`, `roxo`, `rosa`) e papel: `entrada` (onde caem as tarefas novas), `meio`, `analise` ou `concluida`. Exatamente uma `entrada`, uma `analise` e uma `concluida`; a `analise` fica logo antes da concluída (400 `COLUNA_ANALISE_UNICA` / `COLUNA_ANALISE_FORA_DO_LUGAR`); a concluída não precisa ser a última.
- **O status da tarefa de projeto vem sempre do papel da coluna:** `entrada` = `pendente`, `meio` = `andamento`, `analise` = `analise`, `concluida` = `concluida`. Entrar na coluna concluída grava a data de conclusão (hoje) e quem moveu; sair apaga os dois. Em análise não grava conclusão, não pesa na ocupação, não é atrasada nem a vencer, e conta como aberta no progresso.
- **Aprovação (32a):** concluir (soltar em Concluído, `PATCH /status` com `concluida`, PUT com a coluna concluída, ou criar já nela) vira pedido em **Em análise** para quem não aprova. Aprova quem tem `tarefas.aprovar` e abre o projeto, ou o líder do projeto comum (fora do geral e da Inovação) quando não é responsável da tarefa. Quem aprova conclui direto. Análise → Concluído = aprovar; análise → coluna comum = devolver (quem aprova) ou retirar o pedido (o responsável); concluída → outra coluna = reabrir (só quem aprova). Avisos no sininho: `tarefa_para_aprovar` (ao líder, se ele aprova aquele pedido; senão à gestão da área do projeto; senão a quem abre todos), `tarefa_aprovada` e `tarefa_devolvida` (aos responsáveis). Regra em `destinoNoQuadro.ts`.
- **Ordem manual (32a):** `tarefas.posicao`. Tarefa nova e tarefa que muda de coluna entram no fim; `PATCH /tarefas/:codigo/coluna` aceita `antesDe` (código da tarefa que fica logo depois; nulo = fim); `antesDe` fora da coluna = 409 `QUADRO_MUDOU`. Reordenar na mesma coluna: toda a equipe atual.
- `PUT /projetos/:codigo/colunas` grava a lista inteira numa transação: `{ colunas: [{ codigo?, nome, cor, papel }], destinos: { "<coluna excluída>": "<coluna de destino>" } }`. Coluna excluída com tarefas exige destino; as tarefas movidas, ou de coluna cujo papel mudou, têm status e conclusão recalculados. Erros 400 dizem o campo e a coluna. Coluna enviada com código que não está mais no projeto (outra pessoa a excluiu), ou tarefa que caiu numa coluna excluída durante a gravação: 409 `QUADRO_MUDOU`, e a tela recarrega o quadro.
- `PATCH /tarefas/:codigo/coluna` move a tarefa (`{ codigoColuna, antesDe? }`); coluna de outro projeto dá 400. `PATCH /tarefas/:codigo/status` segue existindo: em tarefa de projeto, `concluida` vai para a coluna concluída, `pendente` para a de entrada e `andamento` para a primeira coluna `meio` (ou fica onde está, se já está numa); se o projeto não tem coluna `meio`, `andamento` cai na coluna de entrada (e a tarefa fica `pendente`). Mover exige a mesma permissão de concluir ou reabrir (responsável, líder ou gestão); sem ela, 403.
- A tela Tarefas (todos os projetos) segue por semana, com um selo da etapa no cartão. O prazo da tarefa não depende da coluna.
- Regras: `source/useCases/projetos/GerirColunasProjeto.ts`, `source/useCases/tarefas/MoverTarefa.ts`, `regrasTarefa.ts`.

**Edição pela hierarquia (32a).** Editar, excluir e trocar responsáveis: quem criou (na equipe atual ou gestão) ou quem está **acima de quem criou** no projeto. Nível no projeto (menor = mais alto): presidente 1, diretor 2, gerente 3 (pelo cargo em Projetos), líder do projeto 3,5, assessor 4. Tarefa do diretor: só ele e o presidente; do gerente: ele e diretores; do líder: ele, gerentes e diretores; do membro: todos acima. Quem criou e saiu conta pelo último cargo. A resposta de cada tarefa traz `pode` (`editar`, `mudarStatus`, `reordenar`, `aprovar`, `concluiDireto`, `comentar`).

Tarefa de projeto, pelo papel da pessoa no projeto (`papelNoProjeto`):
| Papel no projeto | Pode |
|---|---|
| Gestão (`tarefas.gerirTodas`) ou líder (no geral, quem lidera a área) | Criar para a equipe, editar pela hierarquia, concluir (gestão: direto; líder: direto a dos outros), aprovar (ver acima), apagar qualquer comentário |
| Participante (equipe atual) | Criar com responsáveis da equipe (sem escolher, fica responsável), editar as que criou, pedir a conclusão das suas (Em análise), reordenar, comentar, apagar os próprios comentários |
| Ex-participante | Ler as tarefas e os comentários; não comenta |
| Nenhum | Só vê as tarefas em que é responsável |

Responsável que já estava na tarefa continua ao editar, mesmo fora da equipe (caso das avulsas migradas com responsável de outra área); quem entra precisa estar na equipe.

Lista (`GET /tarefas`): a gestão recebe todas; o membro recebe as dos projetos de que participa ou participou (no geral, pelos períodos na área ou por liderar a área) e as que tem como responsável. Com `codigoProjeto` de um projeto que vê completo (ex.: o geral de outra área), recebe todas as tarefas dele.

### Capacitações (`/capacitacoes`)
- Todos os logados veem a lista e a ficha, com média e número de avaliações.
- Só a gestão cria, edita, exclui, anexa material e inscreve ou tira outra pessoa (`capacitacoes.gerir`).
- Chamada (presença): a gestão ou quem ministra, depois do início (sessão 28b; `podeFazerChamada`).
- A própria pessoa se inscreve e cancela **até a hora de início**, se houver vaga. A gestão inscreve e tira a qualquer momento. A vaga é conferida no banco (inscrições simultâneas não estouram o limite).
- Presença só depois do início. Só quem teve presença marcada avalia (nota de 1 a 5, "bom" e "melhorar"); avaliar de novo substitui a anterior.
- Avaliações individuais: a gestão lê com o nome; quem ministrou lê sem o nome (ordenadas pela nota); os demais veem só a média (`acessoAosFeedbacks`).
- A lista de inscritos aparece só para a gestão e para quem ministra.
- Horas no perfil contam só com presença marcada.

### Agenda e reuniões (`/agenda`, `/reunioes`; sessão 28b)
- `GET /agenda?de&ate` junta, num período de até 62 dias, as reuniões da pessoa, os prazos das tarefas em que ela é responsável e todas as capacitações (com `inscrito` e `ministra`).
- Cada um vê a própria agenda; a gestão (`projetos.verTodos`) usa `pessoa` para ver a de outra. Prazo de tarefa de projeto sem acesso completo vem sem título e sem código, só com o projeto.
- Reunião: qualquer pessoa logada cria; quem cria é participante. Participantes novos precisam estar ativos na EJ (quem já estava fica, mesmo se saiu). Quem não participa recebe 404 (a gestão vê todas). Só quem criou e a gestão editam e excluem.
- A ficha traz o e-mail de login dos participantes, usado pela tela para montar o link do botão "Criar no Google Agenda" de quem não conectou o Google.
- **Google Agenda (sessão 34b, migração 038):** `GET /google/situacao`, `POST /google/conectar`, `GET /google/retorno` (pública, é o Google que chama; só aceita a conta cujo e-mail é o de login) e `DELETE /google/conexao`. `GET /agenda/google?de&ate&pessoa` traz os eventos do Google lendo sempre com a chave de quem olha (o Google aplica o compartilhamento da dona). Reunião criada por quem conectou grava o evento na agenda dele (`POST /reunioes/:codigo/google` regrava); editar e excluir usam a chave de quem criou; falha do Google nunca desfaz a operação (`google` na resposta; `DELETE /reunioes/:codigo` responde 200 com `{ google }`). Sem as variáveis do Google no servidor o recurso fica desligado. Detalhes na spec `docs/superpowers/specs/2026-12-02-google-agenda-34b-design.md`.

### Biblioteca (`/biblioteca`)
Um módulo só no lugar de Gestão (pastas e documentos), Base de Inteligência e Iniciativas. Guarda o material da Konvex: pesquisas, decisões, aprendizados, documentos, ideias.
- **Item:** título (até 160 caracteres), texto em Markdown simples, links `http(s)://`, anexos, tags, um projeto (opcional) e o sigilo. O autor é quem cadastrou. A lista ordena pelo mais recente alterado. O formulário pede conteúdo, link ou arquivo; a API exige só o título.
- **Sigilo:** **Todos** (padrão), **Só gestão**, **Equipe de um projeto** (exige projeto) ou **Só diretoria** (contratos, sessão 31b).
- **Quem lê:** "Só diretoria" só com `clientes.ver` (nem `biblioteca.verTodos` passa por cima). Fora isso, a gestão lê tudo (`biblioteca.verTodos`). Os demais leem os itens de sigilo Todos e os de projeto de que participam **ou participaram**. Item que a pessoa não lê responde 404, na lista, na ficha, nos anexos e na aba do projeto.
- **Quem cria:** qualquer pessoa logada. Sigilo "Só gestão" só com `biblioteca.gerir`; "Só diretoria" só com `clientes.ver` (403). Ligar a um projeto (em qualquer sigilo): a gestão liga qualquer um; o membro só liga projeto de que participa ou participou.
- **Quem edita e exclui:** o autor ou a gestão (`biblioteca.gerir`). As regras de sigilo e projeto só são conferidas quando esses campos **mudam** no salvar: quem saiu da equipe continua editando e excluindo o próprio item.
- **Projeto ligado que a pessoa não vê:** o item aparece sem projeto (`projeto` nulo), para não revelar o nome. Filtrar a lista por um projeto que a pessoa não vê devolve vazio.
- **Busca e filtros:** texto (título, conteúdo e tags) e filtros por tag, projeto, sigilo e autor. Tags e busca fazem o papel das antigas pastas e categorias.
- Na ficha do projeto, a aba **Biblioteca** mostra os itens daquele projeto que a pessoa pode ver.
- Saíram: pastas, categorias, tipos, status, responsável, frente, resultado e aprendizados. O acompanhamento de inovação passa a ser feito com tarefas avulsas de categoria Inovação.

### Anexos (`/anexos`, `/<dono>/:codigo/anexos`)
- Arquivos de itens da Biblioteca, de capacitações e de tarefas (sessão 19). Até 20 MB; PDF, Office, OpenDocument, CSV, TXT, MD, imagens e ZIP. Guardados no disco da VPS.
- **Cada anexo segue as regras do dono** (`GerirAnexos.acesso`): baixa quem lê o dono; envia e exclui quem altera o dono (exceto o dono tarefa, que tem regra própria, abaixo). Excluir o dono apaga os anexos dele. O download é enviado em fluxo (stream), com `Content-Disposition: attachment` e `nosniff`; a visualização de PDF e imagem é só do frontend.
- **Anexos de tarefa** (`POST` e `GET /tarefas/:codigo/anexos`; download e exclusão em `/anexos/:codigo`): ver e baixar = quem vê a tarefa (senão 404, em todas as rotas); anexar = `regrasTarefa().comentar` (equipe atual do projeto; na avulsa, responsável e gestão), senão 403; excluir = quem enviou ou `regrasTarefa().organizar` (líder e gestão; na avulsa, gestão), senão 403. Quem enviou e saiu da equipe ainda exclui o próprio, se ainda vê a tarefa. Regras em `source/shared/seguranca/regrasTarefa.ts` e `source/useCases/anexos/GerirAnexos.ts`. Excluir a tarefa ou o projeto apaga os anexos e os arquivos; as respostas de tarefa trazem `quantidadeAnexos`. O script `conferirAnexos` acha arquivos órfãos; com `--apagar-sem-registro` apaga os arquivos sem registro, menos os de menos de 10 minutos.

### Painel, Visão Estratégica e Precificação (só no frontend)
- **Dashboard**, para todos: tarefas abertas e atrasadas da pessoa, burndown e capacitações inscritas. A faixa com os **sete indicadores** (projetos ativos, em atenção, concluídos, membros ativos, capacitações próximas, tarefas da semana e atrasadas) aparece só com `projetos.verTodos` (`Dashboard.jsx`).
- **Visão Estratégica** (`estrategia.ver`): gestão. Não tem rota na API; o controle é o item de menu.
- **Simular precificação** (`precificacao.simular`): gestão. O cálculo fica no navegador (`src/lib/precificacao.js`) e nada é gravado. As regras ficam no banco (`regras_precificacao`, migração 027, uma linha em JSONB; sem linha, o padrão de `RegrasPrecificacao.ts`): `GET /config/precificacao` exige `precificacao.simular` (membro: 403); `PUT /config/precificacao` exige `configuracoes.editar` (só diretor), com todos os campos obrigatórios e faixas fixas (400 `REGRA_PRECIFICACAO_INVALIDA`, dizendo o campo; margem mínima não passa da padrão). O desconto acima do teto ou sem justificativa só barra o PDF na tela.

## 3. Matriz papel × o que vê e o que faz

Legenda: ✅ pode · ❌ não pode · texto = pode, com a condição. "Código" aponta a ação do catálogo (`catalogoPermissoes.ts`) ou a regra em `source/shared/seguranca/` que decide.

**Sessão 31a:** as colunas Diretor / Gerente / Membro são os **padrões** da migração 030 (seção 1); quem decide de verdade é a grade de Configurações → Permissões, por cargo. Trainee segue o conjunto "Trainee" da grade (por padrão: o do membro, sem liderar e sem Biblioteca).

### Catálogo (grade de permissões)
| Grupo | Permissão | Diretor | Gerente | Membro | Trainee |
|---|---|---|---|---|---|
| Pessoas | `pessoas.ver` (tela Pessoas) | ✅ | ✅ | ❌ | ❌ |
| Pessoas | `pessoas.gerir` (convidar, editar, status, períodos; só abaixo do seu cargo) | ✅ | ✅ | ❌ | ❌ |
| Projetos | `projetos.ver` (tela Projetos) | ✅ | ✅ | ✅ | ✅ |
| Projetos | `projetos.abrirDaArea` (abre os da área do cargo, sem subáreas) | ✅ | ✅ | ❌ | ❌ |
| Projetos | `projetos.abrirTodos` | ✅ | ❌ | ❌ | ❌ |
| Projetos | `projetos.editar` (criar e editar os que abre) | ✅ | ✅ | ❌ | ❌ |
| Projetos | `projetos.excluir` | ✅ | ❌ | ❌ | ❌ |
| Projetos | `projetos.liderar` (pode ser escolhido líder; senão 400 `LIDER_SEM_PERMISSAO`) | ✅ | ✅ | ✅ | ❌ |
| Projetos | `clientes.ver` (telefone e e-mail dos clientes, alterar clientes e sigilo "Só diretoria" na Biblioteca) | ✅ | ❌ | ❌ | ❌ |
| Tarefas | `tarefas.ver` (tela Tarefas) | ✅ | ✅ | ✅ | ✅ |
| Tarefas | `tarefas.gerirTodas` (organiza tarefas dos projetos que abre) | ✅ | ✅ | ❌ | ❌ |
| Agenda | `agenda.ver` | ✅ | ✅ | ✅ | ✅ |
| Agenda | `agenda.gerirTodas` (agenda de outra pessoa, reunião de outros) | ✅ | ✅ | ❌ | ❌ |
| Agenda | `reunioes.criar` | ✅ | ✅ | ✅ | ✅ |
| Capacitações | `capacitacoes.ver` (tela e `GET /capacitacoes`) | ✅ | ✅ | ✅ | ✅ |
| Capacitações | `capacitacoes.gerir` (criar, editar, excluir) | ✅ | ✅ | ❌ | ❌ |
| Capacitações | `capacitacoes.presenca` (chamada de qualquer capacitação; o instrutor sempre faz a dele) | ✅ | ✅ | ❌ | ❌ |
| Biblioteca | `biblioteca.usar` (tela, itens e anexos) | ✅ | ✅ | ✅ | ❌ |
| Biblioteca | `biblioteca.verTodos` (itens "só gestão") | ✅ | ✅ | ❌ | ❌ |
| Biblioteca | `biblioteca.gerir` | ✅ | ✅ | ❌ | ❌ |
| Gestão | `estrategia.ver` (Relatórios) | ✅ | ✅ | ❌ | ❌ |
| Gestão | `relatorios.verTodos` (Contribuição, Alocação e Resumo de toda a EJ; sessão 35a) | ✅ | ❌ | ❌ | ❌ |
| Gestão | `relatorios.verDaArea` (os mesmos relatórios só da área do cargo mais alto e das subáreas, contando só projetos dessa área) | ✅ | ✅ | ❌ | ❌ |
| Gestão | `precificacao.simular` | ✅ | ✅ | ❌ | ❌ |
| Gestão | `gestao.visoes` (Alocação, Campinho, ocupação de todos, passagens antigas no perfil, "Equipe" no sininho, ler o limite de sobrecarga) | ✅ | ✅ | ❌ | ❌ |
| Gestão | `areas.liderarTodas` | ✅ | ❌ | ❌ | ❌ |
| Configurações | `configuracoes.ver` | ✅ | ❌ | ❌ | ❌ |
| Configurações | `config.estrutura` (áreas, cargos abaixo do seu, senioridades, projeto geral, limite de sobrecarga do sininho) | ✅ | ❌ | ❌ | ❌ |
| Configurações | `config.precificacao` | ✅ | ❌ | ❌ | ❌ |
| Configurações | `permissoes.gerir` (a grade) | ✅ | ❌ | ❌ | ❌ |

Dashboard e o próprio perfil ficam sempre abertos. A API cobra o "ver" só onde os dados não são carregados no início do app (Capacitações, Biblioteca); `/usuarios`, `/projetos` e `/tarefas` seguem abertos a todo logado, e o que cada um mostra segue o acesso aos projetos.

### Pessoas e configurações
| Ação | Quem | Código |
|---|---|---|
| Editar o próprio contato, foto, senha, curso, ingresso, data de entrada e data de nascimento (sem apagar) | todo logado | `/auth/perfil`, `/auth/foto`, `/auth/senha` |
| Ver a data de nascimento inteira de uma pessoa | a própria pessoa e quem gere o cadastro dela; os demais só dia e mês (`aniversario`) | `UsuarioRoutes` (`responderPara`), `ObterPerfilPessoa` |
| Ver os aniversariantes do dia e marcar os parabéns como vistos | todo logado | `GET /aniversariantes/hoje`, `POST /aniversariantes/visto` (`Aniversariantes.ts`) |
| Pedir a inclusão de um período passado e cancelar o próprio pedido pendente | só a própria pessoa | `POST` e `DELETE /usuarios/:codigo/pedidos-periodo` (`GerirPedidosPeriodo`) |
| Ler os pedidos de período de uma pessoa | a própria pessoa e quem gere o cadastro dela | `GET /usuarios/:codigo/pedidos-periodo` |
| Aprovar ou recusar pedido de período | `pessoas.gerir`, a pessoa abaixo do seu cargo e, com cargo no pedido, o cargo abaixo do seu | `podeDecidirPedido` (`hierarquia.ts`) |
| Cadastrar, editar, mudar status, reenviar link, lançar períodos | `pessoas.gerir` e a pessoa **abaixo** do seu cargo (sem cargo = abaixo de todos) | `exigirGerirPessoa` (`hierarquia.ts`) |
| Dar período com cargo | só cargo abaixo do seu (403) | `exigirDarCargo` |
| Trocar o cargo de um período aberto (encerra e abre outro na mesma área, na mesma data) | como lançar períodos; o cargo atual e o novo abaixo do seu | `POST /usuarios/:codigo/periodos/:periodo/troca`, `GerirPeriodosArea.trocarCargo` |
| Alterar o próprio cadastro ou períodos pela gestão | só o presidente | `exigirGerirPessoa` (403 `HIERARQUIA.PROPRIO`) |
| Encerrar ou excluir o último período aberto no cargo de presidente | ninguém (400 `PRESIDENTE_VAGO`) | `GerirPeriodosArea` |
| Criar e editar cargos | `config.estrutura`, só abaixo do seu, sem subir acima de si; o do presidente, só o presidente renomeia | `SalvarCargo` |
| Desativar cargo com alguém num período aberto | ninguém (409 `CARGO_COM_OCUPANTES`) | `SalvarCargo` |
| Mudar a grade | `permissoes.gerir`, só colunas abaixo do seu cargo e só permissões que você tem | `GerirPermissoes` |
| Ver ou definir a senha de outra pessoa | ninguém | a senha só é criada pela própria pessoa, pelo link do e-mail |

### Projetos (todo projeto é fechado desde a 31a; o "sigiloso" saiu)
| Ação | Quem | Código |
|---|---|---|
| Abrir por inteiro (ficha, tarefas, equipe, Biblioteca "equipe do projeto") | equipe atual **ou antiga** (quem sai não perde); `projetos.abrirTodos`; `projetos.abrirDaArea` se a área do projeto é a do cargo em Projetos (só a própria área); projeto geral: período aberto na área (32a); líder da área no geral | `acessoAoProjeto` |
| Ver o cartão (nome, tipo, área do interno, situação, líder, equipe atual) | todo logado, nos que não abre (demais rotas: 403 `PROJETO_SEM_ACESSO`; tarefa e anexo: 404) | `cartaoProjeto.ts` |
| Criar projeto | `projetos.editar` e precisa abrir o que cria (estar na equipe inicial, abrir todos ou ser da área) — senão 400 `SEM_ACESSO_AO_CRIAR` | `exigirNaoSeTrancar` |
| Editar, situação, equipe, líder | `projetos.editar` nos que abre; trocar a área sem continuar abrindo o projeto = 400 `SEM_ACESSO_AO_CRIAR` | `ProjetoRoutes` |
| Gerir pessoa inativa | pela posição do **último** cargo que ela teve (ex-diretor inativo segue acima do gerente) | `UsuarioRoutes.posicoesDosCargos` |
| Excluir projeto | `projetos.excluir` | `ProjetoRoutes` |
| Ver o cronograma e `GET /projetos/:codigo/fases` | quem abre o projeto por inteiro (403 `PROJETO_SEM_ACESSO` para cartão) | `ProjetoRoutes` |
| Criar, renomear, reordenar e excluir fases | quem organiza o quadro (líder e gestão); geral = 400 `PROJETO_GERAL_FIXO` | `GerirFasesProjeto` |
| Ver requisitos / criar, editar o texto e excluir | quem abre o projeto por inteiro / líder e gestão (403 `REQUISITO_SEM_PERMISSAO`); geral = 400 `PROJETO_GERAL_FIXO` | `ProjetoRoutes`, `GerirRequisitos` |
| Mudar fase, pronto quando, horas, dependências e requisitos da tarefa (33b) | líder e gestão; os demais = 403 `CRONOGRAMA_SO_LIDER` quando o valor muda (ou vem preenchido ao criar); no geral da área vale a regra de editar | `regrasTarefa.cronograma`, `EditarTarefa`, `TarefaRoutes` |
| Ler pausas e feriados / gravar | todo logado / `config.estrutura` | `GET /pausas`, `PUT /config/pausas` |
| Ver e baixar o próprio certificado (36) | quem esteve na equipe (atual ou antiga), depois das duas assinaturas; os demais = 404 | `GerirCertificados.listarMeus` / `obterCertificado` |
| Assinar, reenviar ao professor e descartar lote; baixar qualquer certificado do lote | quem tem o cargo de posição 1 no momento (presidente); os demais = 403 | `GerirCertificados` |
| Assinar como professor orientador | sem login: link do e-mail (30 dias) + código de 6 dígitos | `POST /assinatura/:token/assinar` |
| Validar um certificado | público, só lote assinado | `GET /validacao/:codigo` |
| Ler e gravar o professor orientador (nome e e-mail) | `config.estrutura` | `GET/PUT /config/certificado` |

### Tarefas
| Ação | Diretor | Gerente | Membro | Código |
|---|---|---|---|---|
| Ver tarefas de projeto | dos projetos que abre (31a) | dos projetos que abre (área do cargo) | dos seus projetos (atuais e anteriores; no geral, se tem ou teve período na área ou lidera a área) | `regrasTarefa().ver` (`acessoAoProjeto`) |
| Criar tarefa (sempre num projeto; sem projeto: 400 `PROJETO_OBRIGATORIO`) | ✅ | ✅ | se é da equipe atual, com responsáveis da equipe (32a) | `tarefas.gerirTodas` / `papelNoProjeto` |
| Editar, atribuir, excluir tarefa de projeto (32a: pela hierarquia de quem criou; 32b: excluir = lixeira de 7 dias, concluída nunca, 409 `TAREFA_CONCLUIDA_NAO_EXCLUI`) | acima de gerente, líder e membro | acima de líder e membro | a que criou; o líder, as de membros | `regrasTarefa().editar` / `nivelNoProjeto` / `LixeiraTarefas.excluir` |
| Ver a lixeira de tarefas do projeto (32b) | quem abre o projeto | quem abre o projeto | quem abre o projeto | `GET /projetos/:codigo/lixeira` / `exigirAcessoCompleto` |
| Restaurar tarefa da lixeira (32b; só dentro dos 7 dias) | quem excluiu ou quem edita a tarefa | idem | idem | `POST /tarefas/:codigo/restaurar` / `LixeiraTarefas.restaurar` |
| Esvaziar a lixeira do projeto (apaga de vez só as que a pessoa restauraria) | idem | idem | idem | `DELETE /projetos/:codigo/lixeira` / `LixeiraTarefas.esvaziar` |
| Ver o histórico da tarefa (32b) | quem vê a tarefa | quem vê a tarefa | quem vê a tarefa (senão 404) | `GET /tarefas/:codigo/historico` / `regrasTarefa().ver` |
| Corrigir a data de conclusão de tarefa concluída (não futura, não antes do início; quem concluiu não muda) | ✅ | ✅ | se é líder, ou participante e responsável, ou participante que criou a tarefa | `PATCH /tarefas/:codigo/conclusao` / `regrasTarefa().mudarStatus` ou `editar` |
| Marcar item do checklist (grava na hora; qualquer item da tarefa) | ✅ | ✅ | se é líder, ou participante e responsável, ou participante que criou a tarefa | `PATCH /tarefas/:codigo/checklist/:item` / `regrasTarefa().mudarStatus` ou `editar` |
| Concluir tarefa de projeto (32a) | direto | direto | pede (vai para Em análise); o líder conclui direto a dos outros no projeto comum | `regrasTarefa().concluiDireto` / `destinoNoQuadro` |
| Aprovar ou devolver tarefa em análise; reabrir concluída (32a) | ✅ (`tarefas.aprovar`) | ✅ (`tarefas.aprovar`) | o líder do projeto comum, se não é responsável | `regrasTarefa().aprovar` |
| Mover tarefa entre colunas comuns | ✅ | ✅ | se é líder, ou responsável, ou criou | `PATCH /tarefas/:codigo/coluna` / `regrasTarefa().mudarStatus` |
| Reordenar cartões na mesma coluna (32a) | ✅ | ✅ | se é da equipe atual | `PATCH /tarefas/:codigo/coluna` com `antesDe` / `regrasTarefa().reordenar` |
| Editar as colunas do quadro do projeto (criar, renomear, reordenar, cor, papel, excluir) | ✅ | ✅ | se é líder do projeto (no geral: se lidera a área) | `PUT /projetos/:codigo/colunas` / `papelNoProjeto` = `gestao` ou `lider` (sem ação nova no catálogo) |
| Ver as colunas do projeto | dos projetos que abre | dos projetos que abre (fora: 403 `PROJETO_SEM_ACESSO`) | dos projetos que abre | acesso completo (`acessoAoProjeto`) |
| Comentar em tarefa de projeto | ✅ | ✅ | se é da equipe atual (no geral: período aberto na área) ou líder | `regrasTarefa().comentar` |
| Ver e baixar anexo de tarefa | ✅ | ✅ | se vê a tarefa (senão 404) | `regrasTarefa().ver` / `GerirAnexos.acesso` |
| Anexar arquivo na tarefa | ✅ | ✅ | se é da equipe atual ou líder | `regrasTarefa().comentar` / `GerirAnexos.acesso` |
| Excluir anexo de tarefa | ✅ | ✅ | o que enviou, ou se é líder | autor ou `regrasTarefa().organizar` / `GerirAnexos.acesso` |
| Apagar comentário | qualquer | qualquer | os próprios (líder: qualquer do projeto) | `TarefaRoutes` + `regrasTarefa().organizar` |
| Ver as contagens de ocupação de todos (abertas, vencem, atrasadas, em análise, projetos; 32b) | ✅ | ✅ | ✅ (trainee também) | `GET /ocupacao?de&ate` (todo logado; só números, sem tarefas) |
| Ver o detalhe da ocupação de uma pessoa | ✅ | ✅ | ✅ (trainee também) | `GET /ocupacao/:codigoUsuario` / `ConsultarOcupacao.dePessoa` (`acessoAoProjeto` por tarefa) |

Sessão 32b (ocupação por contagem; substitui a % da 24a): os números de cada pessoa são visíveis a todo logado, porque contam todas as tarefas (inclusive as de projetos que quem pede não abre). O detalhe mostra cada tarefa aberta ou atrasada pelo acesso de quem pede ao projeto dela: `completo` = linha da tarefa (título, prazo, projeto); `cartao` = uma linha por projeto com o nome e a quantidade, sem títulos; projeto que já não existe = "outras", só a quantidade. Não há mais aviso ao salvar. A sobrecarga voltou ao sininho na 32c, pela contagem (seção 3, "Painel e telas da gestão").

Sessão 23b: a tarefa avulsa acabou e a ação `tarefas.atribuir` saiu do catálogo (a gestão organiza qualquer tarefa com `tarefas.gerirTodas`). No projeto geral da área, quem tem período aberto é a equipe atual (desde a 32a, só ela abre o geral, além de quem lidera a área e da gestão com permissão) e quem tem cargo que lidera a área é líder (organiza, mas não é responsável).

### Capacitações
| Ação | Diretor | Gerente | Membro | Código |
|---|---|---|---|---|
| Ver lista, ficha, média e material | ✅ | ✅ | ✅ | só login (`GerirCapacitacoes.listar`) |
| Criar, editar, excluir, anexar material | ✅ | ✅ | ❌ | `capacitacoes.gerir` |
| Inscrever-se e cancelar | a qualquer hora | a qualquer hora | até o início, com vaga | `GerirCapacitacoes.inscrever/cancelar` |
| Inscrever ou tirar outra pessoa | ✅ | ✅ | ❌ | `capacitacoes.gerir` |
| Ver inscritos | ✅ | ✅ | se ministra | `podeGerirCapacitacoes` / `ehInstrutor` |
| Fazer a chamada (depois do início) | ✅ | ✅ | se ministra | `capacitacoes.gerir` / `ehInstrutor` |
| Avaliar | se presente | se presente | se presente | `GerirCapacitacoes.avaliar` (presença) |
| Ler avaliações individuais | com nome | com nome | sem nome, se ministrou | `acessoAosFeedbacks` |

### Agenda e reuniões
| Ação | Diretor | Gerente | Membro | Código |
|---|---|---|---|---|
| Ver a própria agenda | ✅ | ✅ | ✅ | só login (`GerirAgenda.agenda`) |
| Ver a agenda de outra pessoa | ✅ | ✅ | ❌ | `projetos.verTodos` |
| Criar reunião | ✅ | ✅ | ✅ | só login |
| Ver reunião | todas | todas | se participa | `GerirAgenda.buscarVisivel` (404) |
| Editar e excluir reunião | todas | todas | se criou | `GerirAgenda.podeAlterar` |

### Biblioteca
| Ação | Diretor | Gerente | Membro | Código |
|---|---|---|---|---|
| Ler itens | todos | todos | sigilo Todos e os dos seus projetos (atuais e anteriores) | `biblioteca.verTodos` / `podeVerItem` |
| Cadastrar item | ✅ | ✅ | ✅ | só login (`SalvarItemBiblioteca`) |
| Usar sigilo "Só gestão" | ✅ | ✅ | ❌ | `biblioteca.gerir` (`exigirPodeUsarSigiloEProjeto`) |
| Usar e ler sigilo "Só diretoria" (31b) | ✅ | ❌ | ❌ | `clientes.ver` (`exigirPodeUsarSigiloEProjeto`, `podeVerItem`) |
| Ver telefone e e-mail dos clientes e alterar a lista (31b) | ✅ | ❌ | ❌ | `clientes.ver` (`ProjetoRoutes.paraResposta`, `exigirPodeAlterarClientes`) |
| Ligar item a projeto | qualquer | qualquer | os que participa ou participou | `biblioteca.gerir` / `exigirPodeUsarSigiloEProjeto` |
| Editar e excluir item e seus anexos | ✅ | ✅ | se é o autor | `biblioteca.gerir` / `podeAlterarItem` |
| Ver o nome do projeto ligado | ✅ | ✅ | só dos projetos que vê (senão, sem projeto) | `projetos.verTodos` / `podeVerProjetoDoItem` |
| Baixar anexo | ✅ | ✅ | se lê o item | `GerirAnexos.acesso` |
| Enviar e excluir anexo | ✅ | ✅ | se edita o item | `GerirAnexos.acesso` |

Perdas da sessão 17: a área **Inovação** não cria mais nada de forma especial; ideias de quem é da área entram como itens da Biblioteca (sugestão: tag `inovacao`).

### Painel e telas da gestão
| Ação | Diretor | Gerente | Membro | Código |
|---|---|---|---|---|
| Dashboard pessoal | ✅ | ✅ | ✅ | menu sem permissão (`registro.ts`) |
| Sete indicadores no Dashboard | ✅ | ✅ | ❌ | `projetos.verTodos` (`Dashboard.jsx`) |
| Visão Estratégica | ✅ | ✅ | ❌ | `estrategia.ver` (menu) |
| Relatórios de contribuição, alocação e resumo (desde a 35b: coluna Com atraso, Resumo por área ou por projeto, filtro de classe) | ✅ toda a EJ | ✅ só a área | ❌ | `relatorios.verTodos` / `relatorios.verDaArea` (`GET /relatorios/*`) |
| Simular precificação | ✅ | ✅ | ❌ | `precificacao.simular` (menu e `GET /config/precificacao`) |
| Alterar as regras da precificação | ✅ | ❌ | ❌ | `configuracoes.editar` (`PUT /config/precificacao`) |
| Sininho: "Precisa de você" (atrasadas, para aprovar, vence hoje ou amanhã, capacitação hoje ou amanhã, pedido de período para decidir) e "Novidades" (tarefa recebida, para aprovar, aprovada, devolvida, capacitação nova, pedido de período aprovado ou recusado) | ✅ | ✅ | ✅ | `GET /avisos` e `PATCH /avisos/lidos`: só login, sem permissão (`ConsultarAvisos.ts`) |
| Aprovar pelo sininho | se aprova a tarefa | se aprova a tarefa | se aprova a tarefa | `podeAprovar` em cada item "Para aprovar" = regra `aprovar` da tarefa; o botão chama `PATCH /tarefas/:codigo/status` (a regra vale no back) |
| "Equipe" no sininho (pessoas acima do limite de sobrecarga) | ✅ | ✅ | ❌ | `gestao.visoes` em `ConsultarAvisos.ts`; vazio para os demais |
| Ler o limite de sobrecarga | ✅ | ✅ | ❌ | `gestao.visoes` ou `config.estrutura` (`GET /config/avisos`, `SalvarConfigAvisos.ts`) |
| Alterar o limite de sobrecarga | ✅ | ❌ | ❌ | `config.estrutura` (`PUT /config/avisos`, 1 a 99, padrão 8) |
| Ligar e desligar os próprios avisos por e-mail | ✅ | ✅ | ✅ | `PUT /auth/perfil` com `avisosEmail`; só a própria pessoa (a gestão não muda o de outra) |
| Visões Alocação e Campinho (Projetos) | ✅ | ✅ | ❌ | `gestao.visoes` (botões, dados e a tela; desde a 32c a tela não pede mais `projetos.editar`) |

Os avisos só falam de tarefas de projetos com acesso **completo**: quem não abre o projeto deixa de receber os avisos das tarefas dele (omitidos na leitura, não apagados). O aviso de tarefa excluída some. Cada lista traz no máximo 30; `numero` = itens de "Precisa de você" + novidades não lidas, só os visíveis; lidos há mais de 30 dias são apagados ao consultar. Marcar como lido só vale para os avisos da própria pessoa e só mexe nas novidades. "Para aprovar" fica em "Precisa de você" (lido ou não) enquanto a tarefa está em análise e a pessoa pode aprová-la.

**E-mails (sessão 32c, migração 034):** tarefa recebida, para aprovar, aprovada e devolvida entram numa fila (`emails_pendentes`) na mesma transação da ação; "vence amanhã" e "atrasou" entram pela rotina das 7h (São Paulo), uma vez por tarefa, pessoa e prazo. A rotina da fila (a cada minuto) confere tudo de novo antes de enviar: pessoa ativa, na EJ, sem convite pendente, com o e-mail ligado, acesso completo ao projeto, tarefa fora da lixeira (e, nos de prazo, ainda aberta com o mesmo prazo). Se algo não passa, a linha é descartada sem envio. O e-mail vai para o endereço da Konvex (`usuarios.email`) com o link `APP_URL/#/tarefas?tarefa=<codigo>`. Capacitação nova e sobrecarga ficam só no sininho.

## 4. Registro da decisão de 14/11/2026 (sessão 17)

Gestão (documentos), Base de Inteligência e Iniciativas guardavam o mesmo tipo de material, com três regras de acesso diferentes. A gestão decidiu **simplificar**: viraram a **Biblioteca**, com uma regra de leitura (sigilo por item) e uma de escrita (autor ou gestão).
- **Dados antigos descartados:** pastas, documentos, itens da Base, iniciativas, ligações e anexos deles. O usuário decidiu começar do zero; a migração 012 apaga tudo e exige backup do banco e da pasta de anexos antes da publicação.
- **Área Inovação perdeu o direito especial** de criar. Tarefa avulsa continua só da gestão.
- **Tarefas** perderam a ligação com iniciativa.
- Spec: `docs/superpowers/specs/2026-11-14-biblioteca-design.md`.

## 4.1. Registro da sessão 22 (foto e links do perfil)

A pessoa passou a ter **foto de perfil** (no lugar do campo `avatar_url`) e os links do perfil ganharam cartões com logo. As **tecnologias** (tabelas `habilidades` e `usuario_habilidades`) saíram do sistema: a migração 016 apaga esses dados, que só voltam do backup anterior à publicação. A foto não cria ação nova no catálogo de permissões (basta estar logado).
- Spec: `docs/superpowers/specs/2026-11-18-perfil-design.md`.

## 4.2. Registro da sessão 23a (áreas por período)

`usuarios.area_codigo`, `usuarios.cargo_codigo`, `historico_areas` e `historico_cargos` viraram a tabela `periodos_area` (migração 017, com a carga do que existia). A regra de liderança por área é provisória e não muda nenhuma permissão na 23a.
- Spec: `docs/superpowers/specs/2026-11-18-areas-design.md`.

## 5. O que ainda não existe
Homologação, auditoria (quem mudou o quê), LGPD e retenção, precificação pela API, e-mails, busca global, Board Tático, CRM. Ver o `.konvex/roteiro.md` (fases 6 e 7).
