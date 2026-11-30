# Sessão 32c: sininho refeito e avisos por e-mail

Data: 29/11/2026. Back e front na branch `feat/sessao-32c`.

## 1. Por quê

- O sininho da 26a é "meio confuso" (usuário, 29/11): duas listas soltas ("Novos" e "Agora"), frases curtas, grupos que precisam de clique para mostrar as tarefas, nenhuma ação no painel, número e ponto vermelho separados. Meta: intuitivo e fácil de usar.
- A reunião das lideranças (26/11) pediu avisos de tarefa e prazo por e-mail. O SMTP já funciona (convite e "Esqueci a senha", 24/11).
- A sobrecarga saiu na 32b junto com a %; volta pela contagem.

## 2. Objetivos

1. Painel do sininho com três partes: **Precisa de você**, **Novidades** e **Equipe** (só gestão).
2. Aprovar uma tarefa direto do painel.
3. E-mail na hora, um por evento (decisão do usuário: opção "a", sem resumo diário).
4. E-mail de prazo: "vence amanhã" e "atrasou", uma vez por tarefa e pessoa.
5. Limite de sobrecarga configurável pela gestão (padrão 8).
6. Interruptor no perfil para desligar os e-mails.

Não objetivos: resumo diário ou semanal por e-mail (a 35 tem resumos); e-mail de capacitação nova e de sobrecarga; aviso de reunião; comunicados (26b); aniversários (34); notificação push.

Anti-objetivos: e-mail que vaza tarefa de projeto que a pessoa não vê completo; e-mail duplicado (mesmo evento duas vezes); e-mail de ação desfeita (transação que deu erro); clique no sininho que exige vários passos para chegar à tarefa.

## 3. Abordagens

- **A) Fila no banco (escolhida pelo usuário, 29/11).** O pedido de e-mail é gravado na mesma transação da ação; uma rotina da API envia a cada minuto. Falha do SMTP ou reinício não perde e-mail; ação desfeita não manda nada; quem clica não espera o Google. Custo: tabela e rotina, até 1 minuto de atraso.
- B) Enviar depois do COMMIT, direto. Mais simples; falha perde o e-mail (só log) e quem clica pode esperar o SMTP.

## 4. E-mails

### 4.1 Quais eventos

| Evento | Quem recebe | Quando |
| --- | --- | --- |
| Tarefa recebida (`tarefa_recebida`) | responsável novo, exceto o autor | na hora |
| Para aprovar (`tarefa_para_aprovar`) | quem aprova (`quemAprova` atual) | na hora |
| Aprovada (`tarefa_aprovada`) | responsáveis, exceto o autor | na hora |
| Devolvida (`tarefa_devolvida`) | responsáveis, exceto o autor | na hora |
| Vence amanhã | cada responsável | rotina das 7h (São Paulo) |
| Atrasou | cada responsável | rotina das 7h, no primeiro dia depois do prazo |

Capacitação nova e sobrecarga: só no sininho (decisão do Claude: capacitação nova iria a ~30 pessoas de uma vez; sobrecarga é olhar de gestão).

Prazo: conta tarefa não concluída, não em análise, fora da lixeira, de projeto ativo. "Vence amanhã" = prazo é amanhã; "atrasou" = prazo foi ontem. Fim de semana não muda a regra (decisão do Claude).

### 4.2 Fila (`emails_pendentes`, migração 034)

- Colunas mínimas: código, `codigo_usuario`, `tipo`, `codigo_tarefa`, `codigo_autor` (nulo nos de prazo), `criado_em`, `enviado_em`, `tentativas`, `ultimo_erro`, `descartado_em`.
- Os quatro eventos "na hora" gravam a linha junto do aviso, onde hoje `registrarAvisos.ts` grava (mesma transação). Uma função só (ex.: `criarVarios` do aviso recebe a ordem de enfileirar) para não esquecer nenhum caminho.
- Os de prazo **não** viram aviso do sininho (o sininho já os mostra em "Precisa de você"); só linha na fila. Índice único (`tipo`, `codigo_tarefa`, `codigo_usuario`, dia do prazo) garante uma vez por tarefa e pessoa; mudar o prazo permite novo aviso para o novo prazo.
- A rotina "enviar e-mails" (a cada minuto) pega as pendentes (`FOR UPDATE SKIP LOCKED`, lote de 20) e **confere tudo de novo na hora de enviar**: pessoa ativa, na EJ, sem convite pendente, com e-mail ligado, acesso completo ao projeto (`acessoAoProjeto`), tarefa existe e fora da lixeira; nos de prazo, a tarefa ainda está aberta com o mesmo prazo. Se não passa: `descartado_em` (sem envio, sem erro).
- O texto é montado no envio (título, projeto, prazo atuais) e vai para `usuarios.email` (e-mail da Konvex).
- Falha do SMTP: `tentativas + 1`, `ultimo_erro`; nova tentativa na próxima volta; depois de 5, descarta e registra no log. Linhas enviadas ou descartadas há mais de 30 dias são apagadas pela rotina diária.
- Dev e teste: o `EnvioEmailLog`/`EnvioEmailMemoria` atuais.

### 4.3 Texto

- Assunto curto e escrito, sem "·" (regra do usuário): "Nova tarefa para você: <título>", "Tarefa para aprovar: <título>", "Tarefa aprovada: <título>", "Tarefa devolvida: <título>", "Vence amanhã: <título>", "Tarefa atrasada: <título>".
- Corpo: quem fez (quando houver), título, projeto, prazo, botão "Abrir tarefa" com link `APP_URL/#/tarefas?tarefa=<codigo>`, rodapé "Você pode desligar estes e-mails em Meu perfil". Texto e HTML no padrão de `textosEmail.ts` (visual da Konvex).

### 4.4 Desligar

- `usuarios.avisos_email BOOLEAN NOT NULL DEFAULT TRUE` (034). Editável pela própria pessoa em `PUT /auth/perfil` e devolvido em `/auth/perfil`. Gestão não muda o de outra pessoa.
- Front: interruptor "Receber avisos por e-mail" no Meu perfil.

### 4.5 Agendador

- `shared/agendador.ts` hoje roda tudo 30 s depois de subir e a cada 24 h. Passa a aceitar dois jeitos por rotina: **intervalo** (a fila, 60 s) e **diária num horário de São Paulo** (7h: prazos, lixeira e limpeza da fila). Rotina diária que perdeu o horário (API fora do ar às 7h) roda ao subir, se ainda não rodou no dia (o índice único da fila evita duplicar).
- Uma instância só da API (VPS). O dia da última execução de cada rotina diária fica no banco (tabela pequena na 034, ex.: `rotinas_execucao(nome, dia)`), gravado ao terminar; a recuperação ao subir lê dali.
- Os e-mails de prazo saem só pela rotina das 7h. Tarefa criada depois das 7h com prazo amanhã não ganha "vence amanhã" naquele dia (o e-mail de tarefa recebida já avisou); criada já atrasada ganha "atrasou" só se o prazo foi ontem.
- `AGENDADOR=desligado` continua desligando tudo.

## 5. Sininho

### 5.1 Resposta de `GET /avisos`

Substitui `gravados`/`situacao` por:

- `acao`: lista plana, ordenada por urgência (atrasadas mais antigas primeiro, depois para aprovar, vence hoje, vence amanhã, capacitação hoje/amanhã). Cada item tem `motivo` (`atrasada` com dias, `para_aprovar` com quem pediu e quando, `vence_hoje`, `vence_amanha`, `capacitacao`), a tarefa (código, título, projeto, prazo) ou a capacitação, e `podeAprovar` (regra `aprovar` da tarefa para quem pede).
  - "Para aprovar" vem do aviso gravado `tarefa_para_aprovar` enquanto a tarefa segue em análise (lido ou não) **e** a regra `aprovar` atual da tarefa vale para a pessoa; sai sozinho quando aprovada, devolvida ou quando a pessoa deixa de poder aprovar. Quem passa a aprovar depois do pedido (troca de cargo) não recebe o item: caso raro, aceito.
  - Até 30 itens na lista; `numero` conta todos (a tela mostra "99+" acima de 99).
- `novidades`: avisos gravados (recebida, aprovada, devolvida, capacitação nova; o "para aprovar" também, como registro), com autor (nome e foto), `criadoEm`, `lido`. Até 30, como hoje.
- `equipe` (só com `gestao.visoes`, a permissão das visões da gestão da 28a; a ocupação é aberta a todos desde a 32b): pessoas com carga **acima** do limite, com nome, foto e número. Carga = `abertas` da semana atual (segunda a domingo; `contarOcupacao` da 32b) + atrasadas com prazo antes da segunda (essas não entram em `abertas`, mas seguem pedindo trabalho). Vazio para os demais.
- `numero`: `acao.length` + novidades não lidas. O ponto vermelho separado sai.
- Sigilo: igual ao de hoje (só tarefas de projeto com acesso completo, antes de contar e cortar).

### 5.2 Painel

```
Avisos                         Marcar tudo como lido  X
PRECISA DE VOCÊ (4)
[Atrasada há 2 dias]  Relatório final       Projeto Alfa
[Para aprovar]        Protótipo da tela     Bia enviou há 1 h  [Aprovar] [Abrir]
[Vence hoje]          Revisar proposta      Projeto Beta
NOVIDADES
(foto) Bia passou a tarefa "Ata" para você          há 2 h
(foto) Caio aprovou "Logo novo"                     ontem
EQUIPE
(foto) Caio está com 9 tarefas abertas nesta semana
```

- Selo colorido com o motivo (atrasada em vermelho, vence hoje em laranja de acento, para aprovar em azul da Konvex). Clicar na linha abre a tarefa (`/tarefas?tarefa=`) ou a capacitação.
- **Aprovar**: só com `podeAprovar`; chama `PATCH /tarefas/:codigo/status` com `concluida` (o caso de uso já passa por `MoverTarefa`/`destinoNoQuadro`, a regra da aprovação vale no back), mostra toast, recarrega o sininho. Devolver = abrir a tarefa (devolver pede explicação).
- Novidades: frase completa ("Bia passou a tarefa "Ata" para você", "Caio devolveu "X"", "Capacitação nova: Excel, 03/12 às 14h"), "há quanto tempo", não lidas em negrito. Clicar marca como lida e navega (como hoje).
- Equipe: clicar leva à visão Alocação (Projetos) da 28a.
- "Marcar tudo como lido" só afeta Novidades. Vazio: "Tudo em dia".
- Celular (375 px): painel em tela inteira. Claro e escuro. Teclado: Esc fecha, foco volta ao sino.
- Mantém: descartar resposta de outra pessoa na troca de conta, polling de 2 min com a aba visível, recarga ao abrir e ao navegar.

## 6. Limite de sobrecarga

- `limite_sobrecarga` (inteiro 1 a 99, padrão 8) guardado no banco (034). Lugar exato: decisão do construtor (tabela própria de id 1, no estilo de `regras_precificacao`).
- `GET/PUT /config/avisos`: ler = `gestao.visoes`; gravar = `configuracoes.editar`. 400 com mensagem do campo fora da faixa.
- Front: campo "Sobrecarga: mais de N tarefas abertas na semana" numa aba de Configurações (junto de regras gerais; o construtor escolhe a aba existente que couber).

## 7. Testes

- Back: unidade da montagem de `acao`/`novidades`/`equipe`; fila (enfileirar na transação, rollback não enfileira, reconferência no envio, descarte por e-mail desligado/sem acesso/tarefa concluída, 5 tentativas, sem duplicar prazo); agendador com horário e recuperação ao subir; integração com a 034 e `TZ=America/Sao_Paulo`; HTTP de `/avisos`, `/config/avisos`, `avisos_email` no perfil.
- Front: `src/lib/avisos.js` (frases, selos, ordem, número) em `test/*.test.js`; e2e `e2e/avisos-32c.mjs`: Bia passa tarefa a Caio (Caio vê novidade e e-mail no `.emails-dev`), Caio entrega, líder aprova pelo painel, gestão vê "Equipe" com limite baixo, desligar e-mail no perfil, troca de conta na mesma aba, 375 px escuro. Levantamento das 52 telas.

## 8. Publicação

Migração 034 (só cria tabela e colunas). Backup, back e front juntos, `Migração aplicada: 034_...sql` no log, `GET /api/config/avisos` 401. Conferir no log da primeira manhã que a rotina das 7h rodou.

## 9. Decisões do Claude (mudar se o usuário discordar)

- Capacitação nova e sobrecarga sem e-mail.
- Aviso de prazo também no fim de semana.
- E-mail para o endereço da Konvex (não o pessoal).
- "Para aprovar" continua em "Precisa de você" mesmo lido, até sair de análise.
- Número do sininho conta também os itens de ação (antes contava só não lidos).
- Sobrecarga = mais que o limite (8 = ok; 9 = sobrecarga); a carga soma as atrasadas de semanas anteriores.
- E-mail de prazo só pela rotina das 7h (sem envio na criação).
- Link do e-mail com a pessoa deslogada: vai ao login; voltar à tarefa depois do login, se a tela de login já não fizer, fica a cargo do construtor.
