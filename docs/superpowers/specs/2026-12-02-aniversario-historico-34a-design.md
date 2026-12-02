# Sessão 34a: aniversário e histórico lançado pela própria pessoa

Data: 02/12/2026. Aprovado pelo usuário em 02/12.

## 1. Por quê

Pedidos das lideranças (26 e 27/11):

- Parabéns de aniversário para todos, na primeira entrada do dia, com foto e confetes. Data de nascimento obrigatória.
- A própria pessoa lança os períodos passados de área e cargo no perfil; a gestão aprova.

A sessão 34 foi dividida (usuário, 02/12): 34a = este documento; 34b = Google Agenda (só contas `@konvexjr.com.br`, app "Interno").

## 2. Objetivos e limites

Objetivos:

- Toda pessoa ativa com login tem data de nascimento. Quem não tem é levado a "Complete seu perfil" ao entrar (regra do usuário, 02/12: dado obrigatório que falta é sempre pedido à pessoa na entrada).
- No dia do aniversário de alguém, todos veem a tela de parabéns uma vez por dia.
- A pessoa pede a inclusão de períodos passados; a gestão aprova ou recusa; os avisos saem no sininho.

Fora:

- E-mail de pedido, aprovação ou aniversário (usuário, 02/12: sininho e a tela bastam).
- Lembrete de aniversário no sininho (segue nos Opcionais).
- Período atual (aberto) pedido pela própria pessoa: segue só com a gestão.

Não pode acontecer:

- Pedido pendente contar como período (permissões, equipe do projeto geral, liderança de área, cargo exibido).
- Ano de nascimento ou idade aparecer para outra pessoa.

## 3. Abordagens

Pedido pendente:

- A. Coluna de situação em `periodos_area`. Descartada: a tabela é lida por permissões efetivas, equipe do geral e liderança; cada leitura precisaria do filtro, e um esquecimento dá acesso indevido.
- **B. Tabela própria `pedidos_periodo` (escolhida).** Nada do que existe lê a tabela. Aprovar cria o período real pelas regras atuais.

"Já vi os parabéns hoje":

- A. Guardar no navegador. Descartada: repete em cada aparelho.
- **B. Guardar no servidor (escolhida):** `usuarios.parabens_visto_em` (data).

Confetes:

- Biblioteca. Descartada: peso no pacote (orçamento de 85 KB na entrada).
- **Feitos em casa (escolhida):** canvas, componente carregado com `lazy()`, sem animação com `prefers-reduced-motion`.

## 4. Aniversário

Banco (migração 037): `usuarios.nascimento DATE NULL`, `usuarios.parabens_visto_em DATE NULL`.

Regras:

- `nascimento`: data válida, no passado, pessoa com 14 a 100 anos (400 `NASCIMENTO_INVALIDO`). Conferido só quando muda.
- Entra em `pendenciasPerfil` (`nascimento`). A própria pessoa preenche em "Complete seu perfil" e edita em "Meu perfil" (não pode apagar). A gestão também edita no cadastro.
- Quem vê o quê: a própria pessoa e quem gere o cadastro dela recebem a data inteira. Os demais recebem só `aniversario` no formato `MM-DD` (perfil da pessoa). Nunca idade.
- Aniversariantes do dia: pessoas ativas na EJ cujo dia e mês são hoje no fuso de São Paulo. Quem nasceu em 29/02 comemora em 28/02 nos anos não bissextos.
- `GET /aniversariantes/hoje` (qualquer logado): `{ dia, visto, pessoas: [{ codigo, nome, foto, cargo, area }] }`. `visto` = `parabens_visto_em` é hoje.
- `POST /aniversariantes/visto` com `{ dia }` (o `dia` devolvido pelo GET; vale hoje ou ontem, senão hoje): grava em `parabens_visto_em` de quem chama.

Tela:

- Depois de entrar (e com o perfil completo), se há aniversariante e `visto` é falso: tela cheia por cima do sistema, confetes, foto (Avatar), nome, cargo e área, botão "Continuar". Fechar chama `visto`.
- Aniversariante vê "Parabéns, <primeiro nome>!". Os outros veem "Hoje é aniversário de <nome>". Vários no dia: todos na mesma tela.
- Falha ao consultar: não mostra nada, não trava a entrada.
- Troca de conta na mesma aba: a resposta de outra pessoa é descartada.
- "Meu perfil" e o perfil de outra pessoa mostram "Aniversário: 15 de março".

## 5. Histórico pela própria pessoa

Banco (037): `pedidos_periodo` (`codigo`, `usuario_codigo`, `area_codigo`, `cargo_codigo` opcional, `inicio`, `fim` obrigatório, `situacao` `pendente | aprovado | recusado`, `motivo_recusa`, `criado_em`, `decidido_por`, `decidido_em`, `periodo_codigo`). Avisos novos: `periodo_para_aprovar`, `periodo_aprovado`, `periodo_recusado` (com `pedido_codigo`).

Rotas:

- `GET /usuarios/:codigo/pedidos-periodo`: a própria pessoa e quem gere o cadastro dela. Pendentes e recusados dos últimos 30 dias.
- `POST /usuarios/:codigo/pedidos-periodo`: só a própria pessoa. `{ codigoArea, codigoCargo?, inicio, fim }`.
- `DELETE /usuarios/:codigo/pedidos-periodo/:pedido`: a própria pessoa cancela um pendente.
- `POST /usuarios/:codigo/pedidos-periodo/:pedido/aprovar` e `/recusar` (`{ motivo }`, obrigatório).

Regras:

- Pedido: `fim` obrigatório e até hoje; `fim > inicio`; área existente; cargo existente se informado. Não pode cruzar com período real da pessoa na mesma área, nem com outro pedido pendente dela na mesma área (409 `PEDIDO_SOBREPOSTO`). O pedido passa pelas mesmas regras do período real (`validarNovoPeriodo`). No máximo 20 pendentes por pessoa.
- Quem decide: quem gere a pessoa (`exigirGerirPessoa`) e, se o pedido tem cargo, está acima desse cargo (`exigirDarCargo`). O presidente lança os próprios períodos direto, como hoje; o pedido dele só ele mesmo aprova, então a tela não oferece o pedido ao presidente.
- Aprovar: numa transação, trava o pedido, cria o período pelo caminho atual (`GerirPeriodosArea`, com todas as validações), grava `aprovado` e o `periodo_codigo`. Se o período já não cabe, 409 com a mensagem da regra e o pedido segue pendente.
- Recusar: grava `recusado` e o motivo.
- Pedido já decidido ou cancelado: 409 `PEDIDO_JA_DECIDIDO`.
- Avisos (na mesma transação): ao criar, `periodo_para_aprovar` para quem pode decidir (ativos, com `pessoas.gerir`, acima da pessoa e do cargo pedido); ao decidir, `periodo_aprovado` ou `periodo_recusado` para quem pediu, e os `periodo_para_aprovar` daquele pedido saem. Cancelar também tira os avisos.

Tela:

- `AreasPessoa` no próprio perfil (quem não gere os próprios períodos): botão "Pedir inclusão de período" (área, cargo opcional, início, fim). Pedidos na lista com o selo "Aguardando aprovação" e "Cancelar"; recusado mostra o motivo.
- No perfil da pessoa, para quem decide: os pendentes com "Aprovar" e "Recusar" (motivo por `alerts`).
- Sininho: `periodo_para_aprovar` em "Precisa de você" (leva ao perfil da pessoa); aprovado e recusado em "Novidades".

## 6. Deixado para quem implementa

- Nomes de arquivos e casos de uso (módulo novo nasce com um caso de uso: `GerirPedidosPeriodo`, `Aniversariantes`).
- Desenho dos confetes e do cartão, no design system "Konvex Jr", claro e escuro, 375 px.
- Guia de uso e doc 06 (seção 3) atualizados no mesmo PR.

## 7. Publicação

Migração 037 só acrescenta. Depois do deploy, todos passam por "Complete seu perfil" para informar o nascimento.
