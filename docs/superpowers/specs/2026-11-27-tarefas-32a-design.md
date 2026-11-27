# Sessão 32a: quadro como o Trello, aprovação de tarefas e equipe das áreas

Data: 27/11/2026. Origem: reunião com as lideranças (26/11) e feedback do diretor (27/11).
A sessão 32 foi dividida: **32a** (este documento) = quadro, aprovação, edição pela hierarquia, equipe e acesso do
projeto geral; **32b** = sininho refeito, avisos por e-mail e ocupação pelo prazo.

## 1. Por que

- O diretor quer o Kanban "igual ao do Trello": hoje o arrastar trava (HTML5 nativo, sem celular) e não dá para
  ordenar os cartões dentro da coluna.
- As lideranças querem que concluir uma tarefa vire um pedido de revisão, aceito como um PR, e que a edição siga a
  hierarquia de quem criou.
- O usuário quer as regras do quadro simples e organizadas (achou confusas as colunas automáticas por data).

Sucesso: arrastar fluido no computador e no celular, ordem manual guardada, ninguém conclui sozinho o que precisa de
aprovação, e o quadro continua fácil de entender.

## 2. Regras que o usuário fixou (não mudar)

1. A pessoa só vê as tarefas dos projetos de que faz parte. A gestão com permissão de abrir o projeto
   (`projetos.abrirTodos`, `projetos.abrirDaArea`, sessão 31a) continua abrindo, porque aprova.
2. Projeto geral: quem é da área acessa as tarefas. **Muda** a regra de 25/11 (geral aberto a todo logado).
3. Todo usuário está sempre na área Projetos (pode estar em outras também).
4. A função da pessoa no projeto geral é o cargo dela na área (ex.: assessor de Inovação → "Assessor" no geral).
5. Aprovação: concluir vira pedido de revisão ("Em análise"), aceito pelo líder, gerente de projetos ou diretor de
   projetos; no geral e na Inovação aceita o gerente para cima.
6. Atrasado **não é coluna**: é um selo vermelho no cartão (decisão de 27/11; troca a coluna obrigatória
   "Atrasado" pedida em 26/11).

## 3. Abordagens consideradas

- **A. Colunas automáticas por data** (Atrasado, Próxima semana...) além das manuais. Descartada: o usuário achou
  confusa; a tarefa sai do lugar onde a equipe a pôs e a ordem manual perde sentido.
- **B. Colunas manuais + duas fixas ligadas à aprovação (Em análise, Concluído) + selo de atraso. Escolhida.**
  Igual ao Trello: a tarefa só muda de coluna por ação de alguém (arrastar, concluir, aprovar, devolver).
- **C. Quadro só por status, sem colunas do projeto.** Descartada: joga fora as colunas editáveis da sessão 21.

## 4. Quadro do projeto

```
| A fazer  | Fazendo  | (auxiliares) | Em análise | Concluído |
| arrasta e ordena (manual)          | fixas, pela aprovação   |
Cartão: [selo vermelho "Atrasada · venceu 25/11"] [avatares] [checklist 2/5] [clipe]
```

- Papéis de coluna: `entrada` (1, fixa no início), `meio` (0 ou mais), **`analise` (nova, 1, fixa)**,
  `concluida` (1, fixa no fim). Nome e cor das fixas seguem editáveis; ordem: entrada, meios, análise, concluída.
  A migração cria "Em análise" em todo projeto existente, logo antes da coluna concluída.
- Status novo `analise` (`StatusTarefa.ANALISE`), derivado do papel da coluna como hoje (`statusDoPapel`).
- **Ordem manual:** coluna nova `tarefas.posicao` (inteiro). Mover = `PATCH /tarefas/:codigo/coluna` com
  `codigoColuna` e a posição de destino (ex.: `antesDe: <codigoTarefa> | null`); o servidor renumera a coluna de
  destino dentro da transação. A migração numera as tarefas atuais pela ordem que a tela mostra hoje.
- **Quem arrasta:**
  - Reordenar dentro da mesma coluna: qualquer pessoa da equipe atual (e quem organiza).
  - Trocar entre colunas manuais: quem pode mudar a situação (`mudarStatus`, como hoje).
  - Soltar em Concluído (ou botão "Concluir"): quem pode mudar a situação. Se a pessoa não aprova, a tarefa vai para
    **Em análise** (o cartão cai lá, não em Concluído).
  - Soltar em Em análise: igual a concluir sem aprovar.
  - De Em análise para Concluído: só quem aprova (= **aprovar**).
  - De Em análise ou Concluído para uma coluna manual: quem aprova (= **devolver** / reabrir). O responsável pode
    retirar o próprio pedido (Em análise → coluna manual).
  - Destino proibido: o cartão volta ao lugar com o toast do erro da API.
- **Selo de atraso:** prazo antes de hoje e status diferente de concluída; em análise não leva selo (o trabalho foi
  entregue). Filtro "Atrasadas" do projeto (24b) continua.
- Ordem dentro de Em análise e Concluído: manual também (mesmo `posicao`), para não ter duas regras.
- Tarefa nova entra no fim da coluna de entrada; tarefa que muda de coluna por ação (concluir, aprovar, devolver)
  entra no fim da coluna de destino.
- `antesDe` que não está mais na coluna de destino: 409 (como o `QUADRO_MUDOU` da 21); a tela recarrega o quadro.
- `ColunasModal` e `PUT /projetos/:codigo/colunas`: Em análise aparece como fixa (nome e cor editáveis, sem excluir,
  sem mover); só os meios se reordenam. O PUT exige exatamente uma coluna de cada papel fixo.

## 5. Aprovação

- Permissão nova `tarefas.aprovar` no catálogo (grupo Tarefas), padrão para gerentes, diretores e presidente
  (posição 1 a 3). Quem aprova uma tarefa:
  - projeto comum: o líder do projeto **ou** quem tem `tarefas.aprovar` e abre o projeto;
  - projeto geral ou projeto da área Inovação (e subáreas): só quem tem `tarefas.aprovar` e abre o projeto (o líder
    de projeto não basta);
  - "abre o projeto" inclui `projetos.abrirDaArea` (o gerente de projetos da área aprova).
- Tabela de conclusão (quem solta em Concluído ou clica "Concluir"):

  | Quem conclui | Tarefa de outra pessoa | Tarefa em que é responsável |
  | --- | --- | --- |
  | Tem `tarefas.aprovar` e abre o projeto | conclui direto | conclui direto |
  | Líder do projeto comum (sem `tarefas.aprovar`) | conclui direto | vai para Em análise |
  | Líder em projeto geral/Inovação, ou membro | vai para Em análise | vai para Em análise |

  O líder nunca aprova o pedido em que ele é responsável; esse pedido fica para quem tem `tarefas.aprovar`.
- Quem recebe o aviso "Tarefa para aprovar": o líder (projeto comum, quando ele pode aprovar aquele pedido); senão,
  quem tem `tarefas.aprovar` pela área do projeto (`projetos.abrirDaArea` com cargo na área). Diretores não são
  avisados de cada pedido, mas podem aprovar. Se ninguém da área existir, avisa quem tem `projetos.abrirTodos`.
- `dataConclusao` é gravada na aprovação (ou na conclusão direta), não no pedido.
- Ficha da tarefa: botões "Aprovar" e "Devolver" para quem aprova; texto "Aguardando aprovação de <líder/gestão>".
- Aviso no sininho: "Tarefa para aprovar" ao líder (ou a quem tem `tarefas.aprovar` com acesso, quando o líder pediu
  ou no geral/Inovação) e "Tarefa aprovada/devolvida" ao responsável. Só aviso gravado simples da 26a; o redesenho do
  sininho e o e-mail são da 32b.

## 6. Edição pela hierarquia

Nível de uma pessoa **no projeto da tarefa**: presidente (posição 1) < diretor (2) < gerente (3) < líder do projeto
< membro. "Acima" = nível menor. Gerentes de áreas diferentes ficam no mesmo nível.

- Editar e excluir a tarefa (texto, prazo, responsáveis, checklist, dificuldade): quem criou (se ainda abre o
  projeto) e quem está **acima** de quem criou e abre o projeto.
  - Tarefa do diretor: só ele (e o presidente); do gerente: ele e diretores; do líder: ele, gerentes e diretores; do
    membro: todos acima dele.
- Todos da equipe criam tarefas (hoje o participante cria só para si: passa a poder pôr responsáveis da equipe).
- Mudar a situação e arrastar seguem a seção 4; marcar item do checklist segue a 24b.
- O nível do criador é calculado na hora (cargo e liderança atuais), não gravado. Criador inativo conta pela
  posição do último cargo (regra da 31a); criador que não abre mais o projeto não edita, mas o nível dele continua
  valendo para decidir quem está acima.
- Responsável que não criou a tarefa: muda a situação (seção 4) e marca o checklist (24b); não edita o texto.

## 6b. Status `analise` no resto do sistema

- Ocupação semanal (24a): tarefa em análise **não conta** (o trabalho foi entregue).
- % de progresso do cartão (31b) e indicadores: só concluída conta como feita; em análise conta como aberta.
- Sininho (26a): em análise não entra em "atrasadas" nem "a vencer".
- Filtros de status nas telas ganham "Em análise".
- Visibilidade da tarefa continua só pelo acesso ao projeto (31a): quem deixa a área perde as tarefas do geral dela,
  mesmo sendo responsável.

## 7. Equipe das áreas e projeto geral

- **Área obrigatória:** coluna `areas.obrigatoria` (no máximo uma). A migração marca a área cujo nome é "Projetos"
  (consulta prévia na VPS antes do deploy; parar se não houver exatamente uma) e abre um período sem cargo nela, desde
  a data de entrada da pessoa, para todo ativo/trainee que não tem período aberto nela (convite pendente incluso).
  Período sem cargo não dá acesso extra além do geral da área (`projetos.abrirDaArea` só vale com cargo, como na 31a).
  - Pessoa nova: o período na área obrigatória abre sozinho ao cadastrar.
  - Encerrar o período da área obrigatória de quem continua na EJ: 400 `PERIODO_AREA_OBRIGATORIA`. Sair da EJ encerra
    tudo, como hoje.
- **Função no geral:** a participação montada por `comEquipeDaArea` leva `funcao` = nome do cargo do período (vazio
  se o período não tem cargo).
- **Acesso ao geral:** sai o `geralDaArea → completo`. Abre o geral quem tem período aberto na área, quem lidera a
  área, `projetos.abrirTodos` e `projetos.abrirDaArea` (regra da 31a). Os demais veem o cartão. Como todos estão em
  Projetos, todos abrem o geral de Projetos.
- Atualizar a seção 3 do `docs/sistema/06_documento_do_sistema.md` no mesmo PR.

## 8. Quadro da tela Tarefas (minhas tarefas, por semana)

```
| Essa semana | Semana que vem | Daqui a 2 sem. | Em análise | Concluído |
```
- Mesma biblioteca de arrastar; arrastar entre semanas continua trocando o prazo (regra atual).
- Coluna Em análise nova; soltar em Concluído segue a seção 4 (pode cair em Em análise).
- Atrasadas continuam em "Essa semana", com o selo.
- Ordem dentro da coluna: prioridade e prazo (sem ordem manual aqui; a ordem manual é do quadro do projeto).

## 9. Como o arrastar é feito

- `@dnd-kit/core` + `@dnd-kit/sortable` (versão fixa, publicada há mais de duas semanas): mouse, toque e teclado,
  animação ao reordenar, rolagem automática.
- Atualização otimista: o cartão fica onde foi solto já; se a API recusar, volta e mostra o erro.
- No celular: toque longo (~250 ms) para começar a arrastar, para não brigar com a rolagem.
- `KanbanEtapas` (projeto) e `KanbanTarefas` (tela Tarefas) passam a usar a mesma base.

## 10. Fora do escopo (32b ou depois)

Sininho refeito, avisos por e-mail, ocupação pelo prazo (32b). Colunas automáticas por data. Ordem manual no quadro da
tela Tarefas. Os opcionais pendentes (e2e antigos, deslogar raro, containers sem root) só se couberem.

## 11. Anti-objetivos

- Tarefa mudar de coluna sem ação de alguém.
- Membro conseguir pôr tarefa em Concluído sem aprovação.
- Quadro mais difícil de ler do que o de hoje.

## 12. Deixado ao construtor

Formato exato do corpo do `PATCH /coluna`, renumeração, nomes de códigos de erro novos (com mensagens que dizem o
campo), visual do selo e dos botões no padrão Halo (claro e escuro, 375 px), divisão em commits.

## 13. Chamadas do Claude (o usuário pode mudar)

- Status `analise` novo em vez de flag separada.
- Permissão `tarefas.aprovar` em vez de regra fixa por cargo (segue o modelo da 31a).
- Em análise não leva selo de atraso e não conta como atrasada no sininho.
- Reordenar dentro da coluna liberado a toda a equipe; trocar de coluna segue `mudarStatus`.
- Área obrigatória marcada por coluna `areas.obrigatoria`, não pelo nome.
- Período sem cargo na área obrigatória = função vazia no geral.
- Tabela de conclusão da seção 5 (gestão conclui direto até a própria; líder conclui direto a dos outros).
- Aviso de aprovação vai ao líder ou à gestão da área, não a todos os diretores.
- Em análise fora da ocupação e do sininho de atraso; conta como aberta no % e nos indicadores.
- Quem deixa a área perde as tarefas do geral dela, mesmo sendo responsável.
- Responsável que não criou não edita o texto da tarefa.
