# Sessão 32b: histórico das tarefas, lixeira, arquivamento e ocupação por contagem

Data: 28/11/2026. Origem: roteiro da sessão 32 (reunião de 26/11) e conversa com o usuário em 28/11.
A sessão 32b foi dividida (usuário, 28/11): **32b** (este documento) = histórico, lixeira, arquivamento com "Ver mais"
e ocupação por contagem; **32c** = sininho refeito e avisos por e-mail (inclusive o aviso de sobrecarga novo).

## 1. Por que

- A gestão quer saber **se pode passar outra coisa a uma pessoa num período**. A ocupação em % (dificuldade × dias
  úteis ÷ teto, sessões 24a e de interface) não responde isso: o prazo não mede esforço (7 dias para algo de 3 horas;
  coisa urgente que toma o dia) e a dificuldade escolhida a dedo é chute. O usuário pediu tirar a % e mostrar
  **contagens por período**.
- Os relatórios da sessão 35 (consultas dinâmicas, consultas fixadas, resumos da semana e do mês para a gestão)
  precisam de **histórico das tarefas**. Histórico só existe a partir do dia em que se começa a gravar: por isso
  entra agora.
- O quadro fica poluído com concluídas antigas e colunas cheias.
- Tarefa concluída hoje pode ser excluída (a regra de excluir é a de editar, sem olhar o status), o que apagaria
  números do passado.

Sucesso: a gestão escolhe um período e vê quem está livre; toda mudança relevante de tarefa fica registrada com
autor e data; o quadro mostra só o que importa; nada concluído some.

## 2. Regras que o usuário fixou (não mudar)

1. Ocupação = **contagem por período**, sem %, horas, dificuldade ou teto (28/11, opção "A").
2. O histórico das tarefas é gravado (28/11).
3. Tarefa **concluída não pode ser excluída** (28/11).
4. Tarefa excluída fica **7 dias** guardada e depois é apagada de vez (28/11).
5. Concluídas antigas saem do quadro sozinhas, e coluna com muitos cartões tem "Ver mais" (28/11).
6. Consultas fixadas e resumos semanais/mensais são da **sessão 35** (fora daqui).

## 3. Abordagens consideradas

- **Histórico:** (escolhida) tabela de eventos gravada pelos casos de uso na mesma transação da mudança, com autor.
  Descartada: trigger no banco (não sabe quem fez nem distingue "aprovada" de "mudou de coluna").
- **Lixeira:** (escolhida) exclusão lógica na própria `tarefas` (`excluida_em`, `excluida_por`) + rotina diária
  dentro da API que apaga as de mais de 7 dias. Descartadas: tabela-cópia de excluídas (duplica o modelo e os
  anexos) e cron externo na VPS (mais passos de publicação, fácil de esquecer).
- **Ocupação:** (escolhida) contagens calculadas na leitura. Descartadas: % pelo prazo (o prazo não mede esforço)
  e horas estimadas por tarefa (ninguém preenche direito; o número volta a mentir).
- **Arquivamento:** (escolhido) filtro pela data de conclusão, sem estado novo. Descartado: botão/estado
  "arquivada" (mais um passo manual, mais um status para todo `CASE` do SQL; lição da 32a).

## 4. Histórico das tarefas

Tabela `tarefa_eventos`:

| Coluna | Conteúdo |
| --- | --- |
| `codigo` | uuid |
| `tarefa_codigo` | FK para `tarefas`, `ON DELETE SET NULL` (o evento sobrevive à tarefa apagada de vez) |
| `projeto_codigo` | cópia do projeto no momento do evento (sem FK: sobrevive à exclusão do projeto) |
| `titulo` | cópia do título da tarefa no momento do evento |
| `tipo` | texto com CHECK (lista abaixo) |
| `autor_codigo` | quem fez; nulo quando foi o sistema (ex.: migração) |
| `em` | `timestamptz`, padrão `now()` |
| `dados` | JSONB com o que mudou (`antes`/`depois` do campo, coluna de origem e destino etc.) |

Índices: `(tarefa_codigo, em)` e `(em)` (os relatórios da 35 filtram por período).

Tipos e quando gravar:

| Tipo | Quando | `dados` |
| --- | --- | --- |
| `criada` | POST da tarefa | coluna, responsáveis, início, prazo |
| `movida` | mudou de coluna sem mudar o efeito (auxiliar → auxiliar) | coluna de / para |
| `enviada_analise` | entrou em "Em análise" (pedido de revisão) | coluna de origem |
| `aprovada` | aprovação (de análise para concluída) | — |
| `devolvida` | devolução (de análise para outra coluna) | coluna destino |
| `concluida` | concluída direto (quem aprova concluiu) | coluna de origem |
| `reaberta` | saiu de concluída | coluna destino |
| `prazo` | início ou prazo mudou | antes / depois |
| `responsaveis` | responsáveis mudaram | incluídos / retirados (códigos) |
| `conclusao_corrigida` | `PATCH /conclusao` mudou a data | antes / depois |
| `titulo` | título mudou | antes / depois |
| `descricao` | descrição mudou | antes / depois (texto inteiro) |
| `checklist` | item incluído, retirado, renomeado, marcado/desmarcado ou com responsável trocado | item, ação, antes / depois |
| `comentario` | comentário incluído ou excluído | código do comentário e cópia do texto |
| `excluida` | foi para a lixeira | — |
| `restaurada` | saiu da lixeira | — |

Só a **posição dentro da mesma coluna** (reordenar) não gera evento: um arrastar gera vários e não diz nada (usuário,
28/11: o resto entra). Um PUT que muda prazo e responsáveis grava dois eventos.

O efeito da mudança de coluna já é decidido por `destinoNoQuadro` (32a); o evento usa o mesmo resultado.

**Carga inicial (migração):** para cada tarefa existente, um `criada` com a `data_inicio` (`tarefas` não tem data de
criação) e autor `criada_por_codigo`, e, se concluída, um `concluida` com a `data_conclusao` e autor nulo. Assim os resumos da 35 já contam o passado conhecido.

**Leitura:** `GET /tarefas/:codigo/historico` para quem vê a tarefa (mesma regra do GET da tarefa; 404 para quem não
vê). Devolve os eventos em ordem, com nome do autor e nomes das colunas/pessoas resolvidos. Na `TaskModal` (modo
editar), uma seção recolhida "Histórico" com uma linha por evento ("28/11 14:05 · Ana enviou para análise").
Chamada do Claude: visível a quem vê a tarefa, não só à gestão (não expõe nada que a tarefa já não mostre).

## 5. Lixeira

- `tarefas.excluida_em timestamptz NULL`, `tarefas.excluida_por` (FK usuário, nulo).
- `DELETE /tarefas/:codigo`: mesma permissão de hoje (`regrasTarefa.editar`); **concluída = 409
  `TAREFA_CONCLUIDA_NAO_EXCLUI`** (mensagem: tarefa concluída não pode ser excluída). Em análise pode ser excluída.
  Grava `excluida_em/por` e o evento `excluida`. Não apaga anexos, comentários nem avisos.
- Tarefa na lixeira **some de tudo**: listas, quadro, Tarefas, perfil, agenda, contagens, avisos (gravados e de
  situação), busca, % de progresso do projeto, cartão. GET da tarefa, comentários, anexos e histórico = 404, exceto
  pela rota da lixeira. Cada consulta de tarefas no SQL e no repositório em memória filtra `excluida_em IS NULL`.
  (Lição da 32a: procurar todo `SELECT ... FROM tarefas`, inclusive os de contagem e os de avisos.)
- `GET /projetos/:codigo/lixeira`: tarefas na lixeira do projeto, com título, quem excluiu, quando e até quando
  dá para restaurar; só para quem tem acesso completo ao projeto. Cada item traz `podeRestaurar`.
- `POST /tarefas/:codigo/restaurar`: pode quem excluiu (se ainda na equipe atual ou com acesso completo) ou quem tem
  `regrasTarefa.editar` naquela tarefa. Limpa `excluida_em/por`, grava `restaurada`. Volta para a mesma coluna, no
  fim da coluna. Restaurar não revalida regras que não mudaram (responsável que saiu da equipe continua; lição da
  24b: regra nova só quando o campo muda).
- Coluna excluída enquanto a tarefa estava na lixeira: `GerirColunasProjeto` move também as tarefas da lixeira para
  o destino escolhido (a FK de coluna continua valendo para elas).
- **Rotina diária:** dentro da API, ao iniciar e depois a cada 24 h (`setInterval`, com `unref`), apaga de vez as
  tarefas com `excluida_em < agora - 7 dias`, por um caminho novo: `factory.emTransacao` + exclusão adiada dos
  arquivos (anexos apagados do disco só depois do COMMIT, como `ArmazenamentoComExclusaoAdiada` em
  `excluirDadosDoProjeto`). O `ExcluirTarefa` de hoje apaga o disco antes e sem transação: não reaproveitar. Idempotente, uma tarefa por vez ou em lote
  pequeno; erro numa tarefa não para as outras e vai para o log. Os eventos dela **ficam** (`tarefa_codigo` vira nulo): uma
  tarefa concluída, reaberta e depois excluída continua contando como concluída naquele dia nos relatórios. A 32c reaproveita este agendador para os
  e-mails, então ele nasce genérico (`shared/agendador.ts` ou similar: registrar tarefa diária com nome).
- Exclusão do projeto (e do geral) continua apagando todas as tarefas, inclusive as da lixeira.

Frontend: aba/botão "Lixeira" no projeto (só aparece com itens), lista com Restaurar; confirmação de excluir passa a
dizer "Fica 7 dias na lixeira do projeto"; botão Excluir some da tarefa concluída.

## 6. Arquivamento e "Ver mais"

- **Arquivada** = concluída há mais de **14 dias** (`data_conclusao < hoje - 14`, no dia de São Paulo). Não é
  estado gravado.
- `GET /tarefas` (todas as variações: projeto, minhas, filtros) deixa de devolver arquivadas por padrão;
  `?arquivadas=incluir` devolve tudo. Na tela Tarefas e no quadro do projeto, filtro "Mostrar arquivadas".
- Arquivadas continuam em: contagens de concluídas (35), histórico, % de progresso do projeto, agenda (passado),
  perfil (se o perfil lista tarefas concluídas) e busca com o filtro ligado. Abrir pelo link (`?tarefa=`) funciona.
- **"Ver mais":** no quadro do projeto e no quadro da tela Tarefas, cada coluna mostra até **20 cartões**; abaixo,
  "Ver mais (N)" mostra mais 20 por clique. Só tela. Arrastar continua funcionando nos cartões visíveis; soltar no
  fim de uma coluna com cartões escondidos põe o cartão no fim da coluna inteira (a posição gravada não pode
  depender do que está na tela).

Chamadas do Claude: 14 dias e 20 cartões, fáceis de mudar (constantes num lugar só).

## 7. Ocupação por contagem

### 7.1 O que sai

- `tarefas.dificuldade`, tabela `horas_dificuldade`, `cargos.teto_semanal_horas`, enum/entidades e repositórios
  ligados (`DificuldadeTarefa`, `HorasDificuldadeRepository*`, `SalvarHorasDificuldade`), `GET/PUT
  /config/horas-dificuldade`, permissão `config.dificuldade` (do catálogo, dos conjuntos gravados e dos cargos).
- `domain/service/ocupacao.ts` como está (dias × %), `avisos` de ocupação nas respostas de gravação de tarefa e o
  `toastWarning` do front, o item `sobrecarga` do sininho (volta na 32c em outra forma).
- Front: campo Dificuldade (Nova tarefa e `TaskModal`), % dos responsáveis, aba Dificuldade e campo Teto em
  Configurações, `ChipOcupacao`/`OcupacaoSemana` como estão, `e2e/ocupacao.mjs`.

### 7.2 O que entra

Para uma pessoa e um período `[de, ate]` (dias, inclusive):

| Número | Regra |
| --- | --- |
| `abertas` | tarefas em que é responsável, não concluídas, **não em análise**, de projeto ativo, cujo intervalo início–prazo cruza o período |
| `vencem` | das abertas, as com prazo dentro do período |
| `atrasadas` | não concluídas, não em análise, de projeto ativo, com prazo antes de hoje (independe do período) |
| `emAnalise` | em análise, em que é responsável (entregue, esperando aprovação; não pesa, mas informa) |
| `projetos` | projetos ativos (não gerais) em cuja equipe atual está |

"Projeto ativo" = mesma regra de hoje da ocupação (não concluído nem arquivado). Tarefa na lixeira não conta.

API:
- `GET /ocupacao?de=AAAA-MM-DD&ate=AAAA-MM-DD` (substitui `?semana=` e `SEMANA_INVALIDA`; front publicado junto):
  as mesmas pessoas de hoje (`STATUS_NA_EJ`: ativo e trainee), números acima. Sem
  `de/ate` = semana atual (segunda a domingo). `ate < de` ou data inválida = 400 com o campo (`PERIODO_INVALIDO`).
  **Sem limite de tamanho** (usuário, 28/11: ver anos anteriores). O seletor da tela ganha "Este ano" e "Ano
  passado". Quem pode: igual a hoje (todo logado vê os números; são só contagens).
- `GET /ocupacao/:codigoUsuario?de&ate`: os números e a lista das tarefas que entram em `abertas`/`atrasadas`,
  com o sigilo de hoje (`acessoAoProjeto`: completo = tarefa; cartão = linha do projeto com quantidade).
- O perfil devolve as contagens da semana atual no lugar de `ocupacao`.

Front (cada lugar que hoje mostra %):

| Lugar | Passa a mostrar |
| --- | --- |
| Perfil | cartão "Tarefas da semana": abertas, vencem, atrasadas, em análise, projetos; seletor de período (esta semana, próximas 2 semanas, este mês, datas) e a lista |
| Pessoas | coluna "Abertas (semana)" com atrasadas em destaque; ordenável |
| Equipe do projeto e "Adicionar à equipe" | "7 abertas · 1 atrasada" ao lado do nome |
| Alocação (28a) | tabela por pessoa com as cinco colunas e seletor de período, ordenada da mais livre para a mais cheia (abertas, depois vencem) |
| Campinho | rótulo com abertas no lugar da % |
| Dashboard | cartão "Quem está livre" (menos abertas na semana) e quem tem atrasadas |
| Nova tarefa / `TaskModal` | ao escolher responsável, "Ana: 7 abertas nesse prazo" (período = início–prazo da tarefa, só informativo |

Nada de cor por % ou "acima de 100%". Atrasada continua em vermelho.

## 8. Migração 033

1. `tarefa_eventos` + carga inicial (seção 4).
2. `tarefas.excluida_em`, `tarefas.excluida_por`.
3. Apaga `tarefas.dificuldade`, `horas_dificuldade`, `cargos.teto_semanal_horas` e a permissão
   `config.dificuldade` onde estiver gravada. Lição da 31a: `DROP COLUMN` derruba CHECK de várias colunas em
   silêncio; conferir e recriar.
4. (Sobrecarga não é gravada: sai do cálculo em `situacaoAvisos.ts`/`ConsultarAvisos`, sem passo na migração.)

Publicação: backup antes (a 033 apaga dados de dificuldade e teto); back e front juntos; `Migração aplicada:
033_...` no log. Voltar = restaurar o `pg_dump`.

## 9. Fora do escopo

- Sininho refeito, avisos por e-mail, aviso novo de sobrecarga por contagem: **32c**.
- Consultas dinâmicas, consultas fixadas, resumos semanal e mensal, telas de relatório sobre o histórico: **35**.
- Feriados (só importavam para a %).

## 10. Anti-objetivos

- Número de ocupação que pareça preciso sem ser (nada de %, horas ou "capacidade").
- Perder qualquer tarefa concluída ou seu histórico por exclusão.
- Tarefa da lixeira vazando em alguma lista, contagem ou aviso.
- Regra nova travando edição de dado antigo.

## 11. Deixado ao construtor

- Nomes exatos de arquivos, do agendador e dos códigos de erro além dos citados.
- Como o repositório em memória guarda eventos (precisa existir, como todo repositório).
- Formato exato do `dados` de cada evento, desde que traga o citado na tabela.
- Visual da lixeira e do histórico, dentro do Halo, claro e escuro, responsivo.

## 12. Chamadas do Claude (o usuário pode mudar)

- 14 dias para arquivar; 20 cartões por coluna antes do "Ver mais".
- Histórico visível a quem vê a tarefa.
- Em análise não conta como aberta (já foi entregue); aparece à parte.
- Restaurar volta para a mesma coluna, no fim.
- Eventos do histórico sobrevivem à tarefa e ao projeto apagados (cópia de projeto e título).
- Ocupação lista as mesmas pessoas de hoje (ativos e trainees).
- Tarefa que depende de uma tarefa na lixeira: a dependência é ignorada enquanto a outra estiver lá (decisão do
  construtor se houver caminho mais simples).
- Lixeira por projeto, visível a quem abre o projeto; restaura quem excluiu ou quem pode editar a tarefa.
