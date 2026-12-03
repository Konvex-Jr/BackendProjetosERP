# Sessão 34b: Google Agenda integrado

Data: 02/12/2026. Repositórios: backend e frontend. Migração 038.

## 1. Intenção

Hoje a Agenda do ERP (no Dashboard) junta reuniões do ERP, prazos de tarefas e capacitações. O Google só
entra pelo botão "Criar no Google Agenda", que abre o Google com o evento preenchido; mudar num lado não
muda no outro. As lideranças pediram integração real (reunião de 26/11): a pessoa vê no ERP o que já tem
no Google e a reunião marcada no ERP entra sozinha na agenda do Google, com convite aos participantes.

## 2. Objetivos, fora do escopo e o que seria fracasso

Objetivos:
1. Cada pessoa conecta a própria conta Google (`@konvexjr.com.br`) pelo Meu perfil e pode desconectar.
2. Na Agenda do ERP aparecem os eventos do Google de quem está olhando, junto com o resto.
3. Quem tem `agenda.gerirTodas` e abre a agenda de outra pessoa vê dos eventos do Google dela exatamente o
   que essa pessoa compartilha no Google com quem olha (detalhes, só "Ocupado" ou nada).
4. Reunião criada, editada ou excluída no ERP por quem conectou reflete na agenda do Google de quem criou,
   com os participantes como convidados.

Fora do escopo:
- Mudança feita no Google não volta para a reunião do ERP (sem webhooks, sem sincronização).
- Outras agendas além da principal de cada conta.
- Mandar prazos de tarefas ou capacitações para o Google.
- Login com Google. Link do Meet criado pelo ERP.
- Cópia dos eventos do Google no banco do ERP.

Seria fracasso mesmo funcionando:
- O ERP mostrar a alguém mais do que o Google mostraria (título de evento particular, por exemplo).
- Uma chave do Google legível no banco, no log ou numa resposta da API.
- Falha ou lentidão do Google impedir salvar reunião ou abrir a Agenda.
- Conta de fora do domínio conseguir conectar.

## 3. Restrições

- App OAuth "Interno" do Workspace, criado por um administrador (passo a passo entregue em 02/12). Sem as
  variáveis do Google no servidor, o recurso fica desligado e as telas seguem como hoje.
- Sem dependência nova no backend: chamadas ao Google com o `fetch` do Node 20.
- Pacote de entrada do frontend está em 84,5 de 85 KB: código novo só em telas `lazy()`.
- O Claude não tem a credencial real: testes automáticos usam um Google simulado; o teste real é do
  usuário, depois que o administrador entregar a credencial.

## 4. Abordagens

**A (escolhida pelo usuário, 02/12). Ler com a conta de quem olha.** Para a agenda de outra pessoa, o ERP
chama o Google com a chave de quem está olhando, pedindo a agenda da outra pessoa pelo e-mail. O Google
aplica o compartilhamento que a dona configurou. A dona nem precisa ter conectado. Quem olha sem ter
conectado não vê eventos do Google de ninguém.

B. Ler com a conta da dona e o ERP decidir o que mostrar (particular vira "Ocupado"). Descartada: não
respeita o compartilhamento do Workspace e expõe títulos.

C. Sempre "Ocupado" para terceiros. Descartada: ignora quem escolheu compartilhar detalhes.

Também descartada antes: conta de serviço com delegação para o domínio inteiro (uma chave no servidor
alcançaria todas as agendas da Konvex).

## 5. Desenho

### 5.1 Configuração (backend)

Variáveis: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_RETORNO_URL` (em produção
`https://erp.konvexjr.com.br/api/google/retorno`), `GOOGLE_CHAVE_TOKENS` (32 bytes em base64, cifra as
chaves no banco). Faltando qualquer uma: recurso desligado. `GOOGLE_SIMULADO=1` troca o Google real pelo
simulado (dev e e2e); é ignorada com `NODE_ENV=production`. O domínio aceito é o de `EMAIL_DOMINIO`.
`deploy/docker-compose.prod.yml` e o de dev repassam as variáveis; `docs/PUBLICACAO.md` ganha a seção da
34b com os comandos do `.env` e a cópia do compose.

### 5.2 Banco (migração 038)

- `google_contas`: `usuario_codigo` (PK, FK `usuarios` com CASCADE), `email`, `refresh_token` (texto
  cifrado), `conectado_em`, `precisa_reconectar` (boolean).
- `google_estados`: `estado` (PK, aleatório), `usuario_codigo`, `criado_em`. Uso único, vale 10 minutos.
- `reunioes.google_estado` (`nunca | em_dia | pendente`, padrão `nunca`): ver 5.10, item 1.

O identificador do evento no Google é o código da reunião sem hifens (o Google aceita identificador
escolhido por quem cria, e hexadecimal cabe no alfabeto dele). Não há coluna para ele, e repetir a
gravação não duplica o evento (409 do Google vira atualização).

### 5.3 Porta do Google (backend)

Interface `GoogleAgenda` em `domain/interfaces`, com duas implementações em `infra/google`: a real
(`fetch`) e a simulada em memória. Operações: montar o endereço de consentimento; trocar o código por
chaves (devolve e-mail, domínio e refresh token); renovar o acesso; revogar; listar eventos de uma agenda
num período; gravar, atualizar e excluir evento. Erros do Google viram três casos: `reconectar`
(`invalid_grant`, 401), `sem_acesso` (403 ou 404 na agenda de outra pessoa) e `falhou` (o resto, tempo
esgotado em 8 s).

Cifra: AES-256-GCM em `shared/seguranca`, com IV aleatório por valor. Chave de acesso fica só em memória
(mapa por pessoa, até vencer).

### 5.4 Conexão (caso de uso `GerirGoogle`, rotas `/google/*`)

- `GET /google/situacao` (logado): `{ disponivel, conectado, email, precisaReconectar }`.
- `POST /google/conectar` (logado): cria o estado e devolve `{ url }` do consentimento, com
  `access_type=offline`, `prompt=consent`, `hd=<domínio>`, `login_hint=<e-mail de login>`, escopos
  `openid email https://www.googleapis.com/auth/calendar.events`.
- `GET /google/retorno?code&state` (pública, é o Google que chama): confere e consome o estado, troca o
  código, confere pelo `id_token` que o e-mail é verificado, do domínio e **igual ao e-mail de login da
  pessoa do estado**; grava a conta cifrada; redireciona para `APP_URL/#/perfil?google=ok`. Qualquer falha
  redireciona com `?google=<motivo>` (`cancelado`, `outra_conta`, `fora_do_dominio`, `expirado`, `falhou`),
  sem detalhe técnico na URL.
- `DELETE /google/conexao` (logado): revoga no Google (se falhar, segue) e apaga a conta.
- Pessoa inativada ou que sai da EJ: a conta do Google é apagada junto (revogação tentada).
- Renovação que volta `invalid_grant`: marca `precisa_reconectar`; a tela pede para conectar de novo.

### 5.5 Leitura

`GET /agenda/google?de&ate&pessoa` (mesmas regras de período e de permissão do `GET /agenda`). Rota à
parte para a Agenda abrir sem esperar o Google. Resposta: `{ situacao, itens }`, com `situacao` em
`indisponivel | desconectado | reconectar | sem_acesso | falhou | ok`.

- Sempre usa a chave de **quem olha**. Agenda própria: `primary`. De outra pessoa: o e-mail de login dela.
- Pede `singleEvents=true`, ordenado, fuso `America/Sao_Paulo`, até 250 eventos.
- Item: `{ tipo: "google", id, titulo, data, hora, duracaoMinutos, diaInteiro, link }`. Evento sem título
  na resposta do Google (só livre/ocupado) vai com `titulo: null` e a tela escreve "Ocupado". `link` só
  na agenda própria.
- Ficam de fora: cancelados; eventos cujo identificador é o de uma reunião do ERP (já aparece como
  reunião); na agenda de outra pessoa, os marcados como "Livre".
- Evento de dia inteiro de vários dias aparece em cada dia do período.
- Nada é guardado no banco. O ERP nunca acrescenta nem inventa campo: repassa o que o Google devolveu.

### 5.6 Gravação

Em `GerirAgenda`, depois de salvar no banco (o Google nunca entra na transação):

- Criar: se quem criou está conectado, grava o evento na agenda dele (título, início, fim, local,
  descrição, participantes pelo e-mail de login como convidados, `sendUpdates=all`) e marca
  `google_estado = em_dia`.
- Editar e excluir: usam a chave de **quem criou**, mesmo quando é a gestão que altera. Só agem se a
  reunião já foi gravada no Google ou se quem criou está conectado.
- Falha do Google não desfaz nem falha a operação do ERP. A resposta da reunião leva
  `google: "gravada" | "falhou" | "sem_conexao" | "indisponivel"`.
- `POST /reunioes/:codigo/google` (quem pode alterar): grava ou regrava no Google. Serve para tentar de
  novo depois de falha e para reuniões criadas antes de a pessoa conectar.
- Excluir no ERP com falha no Google: a reunião sai do ERP e a tela avisa que o evento pode ter ficado no
  Google.

### 5.7 Telas (frontend)

- **Meu perfil:** cartão "Google Agenda". Desconectado: botão "Conectar". Conectado: e-mail e
  "Desconectar" (com confirmação). `precisaReconectar`: aviso e "Conectar de novo". Recurso indisponível:
  o cartão não aparece. Volta do Google com `?google=...` mostra o toast certo e limpa a URL.
- **Agenda:** itens do Google com cor e legenda próprias ("Google"), carregados depois da agenda do ERP
  (esqueleto discreto; falha vira uma linha "Não foi possível ler o Google Agenda", sem travar). Clique
  no item próprio abre o evento no Google em outra aba; "Ocupado" não tem clique. Olhando outra pessoa
  sem ter conectado: linha "Conecte seu Google Agenda para ver os compromissos do Google".
- **Reunião:** para quem criou e está conectado, some "Criar no Google Agenda"; a ficha mostra "No Google
  Agenda" ou, se falhou ou é antiga, o botão "Gravar no Google Agenda". Para quem não conectou, o botão
  antigo continua. Toast de aviso quando o ERP salvou e o Google falhou.
- Memória de tela: a chave dos eventos do Google inclui quem olha e a pessoa vista; troca de conta limpa
  (padrão de `memoriasDaAba`).
- Textos sem "·". Visual Halo, claro e escuro, 375 px.

### 5.8 Testes

- Back: unidade da cifra, do mapeamento evento do Google para item, do identificador; HTTP com o Google
  simulado (conectar, retorno com cada motivo de falha, estado reusado, desconectar, leitura própria e de
  outra pessoa com e sem compartilhamento, gravação com falha); integração da 038 e do repositório.
- Front: testes de `src/lib` (rótulo "Ocupado", mistura e ordem dos itens, textos de situação).
- e2e `google-34b.mjs` com `GOOGLE_SIMULADO=1`: conectar pela tela, ver eventos, criar reunião e ver "No
  Google Agenda", gestão vê "Ocupado" na agenda de outra pessoa, desconectar, troca de conta na mesma aba,
  375 px escuro. Levantamento de 52 telas.

### 5.9 A confirmar com a credencial real

Se o Google devolve os horários de uma agenda compartilhada só como "livre/ocupado" com o escopo
`calendar.events`. Se não devolver, acrescenta-se o escopo `calendar.freebusy` (ajuste no passo a passo do
administrador) e a leitura de terceiros passa pela consulta de livre/ocupado. A porta do Google isola a
troca.

### 5.10 Casos fechados na revisão do desenho (decisões do Claude)

1. **Estado no Google da reunião:** em vez de `google_gravada_em`, a coluna é
   `reunioes.google_estado` (`nunca | em_dia | pendente`). Gravou ou atualizou com sucesso: `em_dia`.
   Edição salva no ERP com falha no Google: `pendente` (a ficha mostra "Gravar no Google Agenda").
2. **Editar reunião `nunca` gravada não cria o evento** (coerente com 6.2): só o botão da ficha cria.
   Editar e excluir só chamam o Google se o estado é `em_dia` ou `pendente`.
3. **Gravada, mas quem criou desconectou ou foi inativado:** sem chave, nada é chamado; a resposta leva
   `google: "sem_conexao"` e o evento fica como está no Google. Ao desconectar, a tela avisa que os
   eventos já criados continuam no Google. **Revisão final (02/12):** a edição nessa situação marca a
   reunião como `pendente` e a tela avisa que o evento não foi atualizado; a exclusão avisa que o evento
   pode ter ficado no Google; o botão antigo de link não aparece para reunião que já tem evento.
4. **Excluir:** `DELETE /reunioes/:codigo` passa a responder 200 com `{ google }` (`excluida`, `falhou`,
   `sem_conexao`, `nao_gravada`). 404 e 410 do Google ao excluir contam como sucesso.
5. **Tempo:** gravação no Google com tempo-limite de 5 s no total (renovação incluída); leitura, 8 s.
   A operação espera esse tempo; não há fila em segundo plano.
6. **Identificador reservado:** se o insert devolve 409, faz `patch` com `status: "confirmed"` (revive
   evento apagado no Google).
7. **Atualização por `patch`**, só com os campos do ERP (título, início, fim, local, descrição,
   convidados). Na lista de convidados, quem já estava mantém o `responseStatus` lido do evento atual.
   `sendUpdates=all` ao criar, ao excluir e quando mudam data, hora, duração, local ou participantes;
   nos demais casos, `none`.
8. **403 do Google:** o `reason` decide. `rateLimitExceeded`, `userRateLimitExceeded`, `quotaExceeded` =
   `falhou`; escopo insuficiente = `reconectar`; o resto, na agenda de outra pessoa, = `sem_acesso`; na
   agenda própria ou na gravação, = `falhou`. **Revisão final (02/12):** na agenda de outra pessoa, escopo
   insuficiente também é `sem_acesso` (senão cada consulta marcaria a conta de quem olha).
9. **Retorno do consentimento:** exige `refresh_token` e `calendar.events` no `scope` devolvido; faltando,
   motivo `sem_permissao` ("Marque a permissão da agenda"). O `id_token` vem direto do Google por TLS:
   confere `aud`, `email_verified`, `hd` e o e-mail, sem validar assinatura. A igualdade com o e-mail de
   login não pode ser afrouxada (é o que protege o estado contra troca de conta).
10. **E-mail de login alterado:** a conta Google da pessoa é apagada (revogação tentada); ela conecta de
    novo com a conta nova.
11. **Campos incertos na leitura de terceiros:** sem `summary` = "Ocupado" (cobre evento particular e
    agenda só livre/ocupado). Sem `transparency` na resposta = mostra. Se a 5.9 cair na consulta de
    livre/ocupado, o item vai com `id: null`, sem dia inteiro e sem filtro de "Livre".
12. **Mais de 250 eventos:** pagina até 1000; passando disso, a resposta leva `cortado: true` e a tela
    avisa.
13. **Evento que é reunião do ERP:** ao gravar, o evento leva `extendedProperties.private.erpReuniao`;
    a leitura descarta por essa marca, sem consulta ao banco. **Revisão final (02/12):** a marca só existe
    na cópia de quem criou; a leitura descarta também pelo identificador das reuniões do ERP do período
    (`idDoEvento`), para o convidado e a gestão não verem a reunião duas vezes.
14. **Inativação e saída da EJ:** a linha de `google_contas` é apagada na transação; a revogação no
    Google é tentada depois do COMMIT (padrão dos arquivos da 24b).
15. **Participante que saiu da EJ** e segue na reunião continua convidado no Google.

### 5.11 O "Link da agenda" do perfil sai (usuário, 02/12)

O cartão "Google Agenda" entra no lugar do campo "Link da agenda" (`calendarioUrl`).

- Migração 038 apaga `usuarios.calendario_url` (os links gravados se perdem; há o backup da publicação).
- Sai de `pendenciasPerfil`, do `PUT /auth/perfil`, do `PUT /usuarios`, da resposta da pessoa, do Swagger
  e dos dados fictícios. Corpo antigo que ainda mande `calendarioUrl` é ignorado, sem erro.
- Front: sai de "Complete seu perfil", do formulário do Meu perfil, de `linksPerfil.js` (cartão do
  calendário no perfil dos colegas) e de `cadastroPessoa.js`.
- Decisão do Claude: **conectar o Google não é obrigatório** e não entra em "Complete seu perfil" (o
  recurso pode estar desligado no servidor e a pessoa pode não querer). O cartão aparece só para a
  própria pessoa; o perfil visto pelos colegas deixa de ter item de agenda.

## 6. Decisões do Claude (mudar se o usuário discordar)

1. A conta Google conectada tem de ser a do e-mail de login no ERP.
2. Reunião antiga não vai sozinha para o Google quando a pessoa conecta; há o botão na ficha.
3. O evento fica na agenda de quem criou a reunião; a gestão que edita não vira dona do evento.
4. Participante sem conta Google conectada recebe o convite do Google do mesmo jeito (é convidado por
   e-mail).
5. Evento marcado "Livre" some só para terceiros; a própria pessoa vê tudo.
6. Sem permissão nova no catálogo: conectar é de todo logado; ver a agenda de outros segue
   `agenda.gerirTodas`.

## 7. Fica para quem implementa

Nomes internos, divisão em arquivos, formato exato dos textos de erro, estilo dos itens do Google na
grade, limpeza de `google_estados` vencidos (na própria criação de um estado novo basta).

## 8. Mudanças da revisão final (02/12)

- Reunião `nunca` cujo pedido de gravação saiu e ficou sem resposta (demora, rede, erro) vira `pendente`:
  o Google pode ter gravado, e só assim a exclusão tenta apagar o evento. Chave recusada segue `nunca`.
- Leitura com um prazo só de 8 s (a renovação da chave gasta do mesmo tempo).
- Cifra com o código da pessoa como dado associado (valor copiado para a linha de outra pessoa não
  decifra) e tag de 16 bytes exigida.
- Sem `EMAIL_DOMINIO`, o domínio aceito é `konvexjr.com.br` (igual ao `hd` do pedido), não o do login.
- E-mail de login gravado com maiúsculas não derruba a conta Google ao editar o cadastro.
