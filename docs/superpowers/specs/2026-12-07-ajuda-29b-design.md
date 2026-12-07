# Sessão 29b: ajuda com o Dash e caixa de sugestões (desenho)

Data: 07/12/2026. Branches `feat/sessao-29b` nos dois repositórios. Migração **041** (a 040 está reservada para o certificado da sessão 36, em espera; o executor aplica por nome as que faltam, então a 040 pode entrar depois sem conflito, desde que as duas não mexam nas mesmas tabelas).

## 1. Intenção

**Para quem chegar não ficar perdido** (usuário, 07/12). Quem entra na Konvex aprende o ERP com o Dash, o mascote: onde as coisas ficam e **como cada funcionalidade funciona** (usuário, 07/12). Junto, qualquer pessoa manda um problema ou uma sugestão de melhoria, e a gestão **só lê a lista** (usuário, 07/12).

Contexto: cerca de 30 pessoas; o menu tem 9 telas (Dashboard, Tarefas, Projetos, Pessoas, Capacitações, Biblioteca, Relatórios, Simulador de Precificação, Configurações), mais Meu perfil e a página do projeto (quadro, cronograma, requisitos). A maquete de 02/12 (`.konvex/mascote/exemplos-ajuda.mjs`, local) foi aprovada pelo usuário e enviada às lideranças.

## 2. Metas, fora do escopo, o que seria fracasso

Metas:
- Boas-vindas do Dash na primeira entrada (inclusive para quem já usa o sistema, na publicação; decisão de 19/11).
- Passeio curto (3 a 5 passos) na primeira visita às telas de quem chega.
- Tutoriais "como funciona" por tela, que a pessoa abre quando quiser pelo botão do Dash.
- Caixa de sugestões: enviar de qualquer tela; gestão lê a lista.

Fora do escopo:
- Passeio nas telas da gestão (Relatórios, Precificação, Pessoas, Configurações): quem chega a elas já conhece o sistema. (Claude, 07/12)
- Situação da sugestão (recebida, em andamento, resolvida), resposta a quem mandou, e-mail de aviso. (usuário: só uma lista)
- Editar os textos da ajuda pela tela (ficam no código).
- Vídeos.

Fracasso, mesmo funcionando:
- Passeio que aponta para o lugar errado, cobre o que a pessoa precisa clicar ou não se fecha (sempre Pular, Esc e clique fora).
- Ajuda que reaparece sozinha depois de vista ou dispensada.
- Tutorial que ensina o que o cargo da pessoa não pode fazer (membro lendo "como aprovar").
- Estourar o orçamento do pacote de entrada (84,9/85 KB hoje).

## 3. Abordagens

- **A. Tudo na tela real** (destaque + balão no passeio e nos tutoriais). Natural, mas frágil: tutorial de fluxo depende do estado da tela (precisa de tarefa no quadro), quebra quando a tela muda, e no celular metade fica escondida.
- **B. Tudo em cartões** (janela com passos, texto e captura). Robusto e igual no celular, mas não mostra "onde fica" na tela da pessoa.
- **C. Misto (escolhida pelo usuário, 07/12).** Passeio da primeira visita destaca a tela real, só em elementos fixos; tutoriais "como funciona" em cartões com passos e capturas.

## 4. O que foi decidido

### 4.1 Boas-vindas
- Aparecem na primeira entrada em que a pessoa já está no Layout (depois de "Complete seu perfil") e depois que a tela de parabéns, se houver, fechar. Nunca as duas juntas.
- Cartão central com `Dash_bandeira`: "Olá, <primeiro nome>! Eu sou o Dash", uma frase sobre o sistema e um resumo de 3 linhas (menu à esquerda: Trabalho, Equipe, Gestão; sininho; botão do Dash no canto). Botões "Começar o passeio" e "Agora não".
- "Começar o passeio": abre o passeio do Dashboard; os passeios das outras telas aparecem na primeira visita a cada uma.
- "Agora não": os passeios **não** aparecem sozinhos; a pessoa usa o botão do Dash. (Claude, 07/12)
- Fechar por Esc ou clique fora marca as boas-vindas como vistas, mas **não** desliga os passeios: eles seguem aparecendo na primeira visita a cada tela. Só o botão "Agora não" desliga. (Claude, 07/12; fechar sem querer não pode tirar a ajuda de quem chega)

### 4.2 Passeio da tela
- Telas com passeio: Dashboard, Tarefas, Projetos (lista), página do projeto (quadro; cronograma e requisitos como passos que apontam para as abas), Capacitações, Biblioteca, Meu perfil.
- 3 a 5 passos. Cada passo: alvo, título curto, texto de 1 a 2 frases, permissão opcional. Destaque com escurecimento em volta e balão com o rosto do Dash (`Dash_pc` recortado em círculo), "Passo 2 de 4", Voltar, Próximo, Pular.
- Alvos marcados no código com o atributo `data-ajuda="<nome>"` em elementos fixos (itens do menu, botões do topo, abas, botão "Nova tarefa"); nunca em cartões ou linhas de dados.
- Passo cujo alvo não existe ou não está visível (permissão, celular) é **pulado**; passo com permissão que a pessoa não tem também. Se não sobra passo, o passeio não aparece e fica marcado como visto.
- Fecha com Pular, Esc, clique fora ou ao trocar de tela; em todos os casos fica marcado como visto.
- Funciona no celular (375 px): balão em baixo ou em cima do alvo, largura da tela.

### 4.3 Botão do Dash e tutoriais
- Botão redondo fixo no canto inferior direito, com o rosto do Dash, em todas as telas do Layout (no celular, acima da barra de baixo). Não aparece no login, "Complete seu perfil", assinatura e validação.
- Abre um painel: "O Dash te ajuda em <tela>", a lista de tutoriais da tela (título e duração estimada), "Refazer o passeio desta tela" (só se a tela tem passeio), "Enviar sugestão ou problema" e "Ver todos os tutoriais".
- Tutorial = cartão em janela com passos numerados; cada passo tem texto e, quando ajuda, uma captura recortada da tela com dados fictícios. Voltar e Próximo; ao fim, "Entendi".
- Tutoriais filtrados pela permissão (`pode(...)`) e pelo cargo da pessoa; um tutorial sem passo permitido some.
- Tutoriais de fluxo que dependem do papel no projeto, não só da permissão (aprovar ou devolver; cronograma, fases, horas; colunas; requisitos): (Claude, 07/12)
  - Na página do projeto, valem os indicadores que a API já manda para o projeto aberto (por exemplo `podeCronograma`, o `pode` das tarefas); sem dado novo na API.
  - Nas outras telas, aparecem para quem tem a permissão da gestão (`tarefas.aprovar`, `projetos.abrirTodos`/`abrirDaArea`) **ou** lidera algum projeto ativo, pelo `liderId` da lista de projetos que o front já carrega. Na dúvida, mostrar: ensinar a um líder é melhor que esconder dele.
- Lista inicial (Claude, 07/12; textos escritos a partir das regras do sistema, revisados pelo usuário no PR):
  - Dashboard: o sininho (Precisa de você, Novidades, Equipe; aprovar pelo sininho); agenda e reuniões (criar, levar ao Google Agenda).
  - Tarefas: criar tarefa; mover no quadro e ordenar; pedir aprovação ("Em análise") e, para quem aprova, aprovar ou devolver; checklist com responsável; lixeira (7 dias) e arquivadas.
  - Projeto: equipe e líder; colunas do quadro; cronograma, fases e horas (para quem organiza); requisitos e PDF.
  - Capacitações: inscrever-se, presença, avaliar; para quem tem a permissão, fazer a chamada.
  - Biblioteca: criar item, sigilo, anexos, ligar a projeto.
  - Meu perfil: foto e links; áreas e pedir período antigo; Google Agenda; avisos por e-mail.
  - Projetos (lista): o que é o cartão e quem abre o projeto.
- "Ver todos os tutoriais": lista agrupada por tela, também filtrada.

### 4.4 O que o sistema lembra
- No servidor, por pessoa (vale em qualquer aparelho): chaves vistas, como `boas-vindas`, `passeio:tarefas`, `passeios:desligados`.
- Em Meu perfil, "Rever as boas-vindas e os passeios" apaga as chaves da pessoa.
- Tutoriais não são marcados (a pessoa abre quantas vezes quiser).

### 4.5 Caixa de sugestões
- Formulário no painel do Dash: tipo (Problema ou Melhoria), texto (obrigatório, até 2000 caracteres) e a tela de onde foi enviado (preenchida sozinha, pelo caminho da rota sem parâmetros de dados). Ao enviar, toast de agradecimento.
- Aba **Sugestões** em Configurações, para quem tem a permissão nova `sugestoes.ver` (padrão: presidente e diretores; entra em `SO_DIRETORIA`; a migração dá a permissão aos cargos e conjuntos que já têm `configuracoes.ver`). A aba só é alcançável com `configuracoes.ver` (a tela de Configurações exige); a grade de permissões mostra isso na descrição de `sugestoes.ver` ("Precisa também de Ver Configurações"). (Claude, 07/12) Lista pelo `Table`: data, tipo, tela, quem mandou, texto; filtro por tipo; mais novas primeiro. Sem exclusão, sem situação.
- Qualquer pessoa logada envia (trainee inclusive). Limite: 20 envios por pessoa por dia (400 com mensagem clara), contra clique repetido.

### 4.6 Imagens
- `Dash_bandeira.png`, `Dash_pc.png` (origem em `.konvex/mascote/`, local) convertidas em WebP para `public/assets/dash/`, fora do pacote JS.
- Capturas dos tutoriais geradas por um script Playwright com os dados fictícios (no molde do `e2e/capturas.mjs`), recortadas no elemento, WebP em `public/assets/ajuda/`. O script é o caminho para atualizar as capturas quando uma tela mudar.

## 5. Restrições

- Pacote de entrada no limite (84,9/85 KB): no pacote só o botão do Dash e um carregador; passeio, painel, tutoriais, textos e formulário entram por `lazy()`/`import()`.
- Design system "Konvex Jr": Inter, marinho, laranja só acento, sem emoji. **Nunca "·" nos textos** (regra do usuário). Claro e escuro. Responsivo só em `src/styles/responsive.css`.
- Voz do Dash: primeira pessoa, frases curtas, "você"; sem cara de texto gerado.
- Back: módulo novo nasce com um caso de uso só (`GerirAjuda` pode juntar vistas e sugestões, ou dois `Salvar*`/`Gerir*`: escolha do construtor); repositório = interface + memória + banco + factories; erros pelos tipos já existentes; mensagens em `mensagensDeErro.ts`.
- Seção da ajuda e da aba Sugestões no `docs/GUIA_DE_USO.md`; permissão nova na seção 3 do `docs/sistema/06_documento_do_sistema.md`.

## 6. Fica com o construtor

- Formato exato das tabelas (sugestão: `ajuda_vista (usuario_codigo, chave, visto_em)` com PK composta e `sugestoes (codigo, usuario_codigo, tipo, texto, tela, criada_em)`), nomes das rotas (sugestão: `GET/POST/DELETE /ajuda/vistas`, `POST/GET /sugestoes`) e formato da chave (validar com padrão curto, por exemplo `^[a-z0-9:-]{1,60}$`).
- Onde ficam os textos (sugestão: `src/ajuda/*.js`, um arquivo por tela) e o componente de destaque.
- Quem mandou uma sugestão e depois saiu da EJ: a lista segue mostrando o nome.
- Testes: unitários do filtro de passos/tutoriais por permissão e alvo; back com HTTP e integração das rotas; e2e `ajuda-29b.mjs` (boas-vindas, passeio pulando passo sem alvo, tutorial filtrado de membro × gerente, sugestão enviada e lida pela diretora, 375 px escuro, troca de conta na mesma aba) e levantamento de 52 telas com a ajuda fechada.
