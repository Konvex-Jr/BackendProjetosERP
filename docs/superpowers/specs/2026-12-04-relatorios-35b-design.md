# Sessão 35b: relatórios montáveis, salvos e fixados

> **Decisão do usuário (04/12/2026): a 35b virou "mini".** O montador, os relatórios salvos e os fixados ficam **adiados** (Opcionais), porque as abas da 35a já respondem quase tudo para uma EJ de cerca de 30 pessoas. Este documento e o plano `docs/superpowers/plans/2026-12-04-relatorios-35b.md` ficam guardados para quando a gestão pedir.
>
> **O que a 35b mini entrega** (sem migração):
> 1. Contribuição: coluna **Com atraso** (concluídas no período depois do prazo, seção 5.2).
> 2. Resumo: tabela **por área ou por projeto** (`?agrupar=area|projeto`; por área, só os projetos da própria área, sem somar subáreas; por projeto, projetos da alçada com algum número ou datas que cruzam o período). Mesmas colunas: Concluídas, No prazo, Atrasadas hoje.
> 3. Filtro **classe** de projeto: na tela Projetos e em Contribuição e Resumo (`?classe=`; recorta tarefas, Projetos e Liderou; capacitações não mudam). Classe inexistente = 400 `CLASSE_INVALIDA`.
> 4. As quatro miudezas da seção 7.

Data: 04/12/2026. Continuação da 35a (`2026-12-02-relatorios-35a-design.md`), que já está publicada.

## 1. Por que

A gestão quer responder sozinha a perguntas sobre **o que cada pessoa está fazendo, em quantidade**, sem esperar uma sessão nova para cada pergunta. Exemplos do usuário (04/12):

- qual membro executou mais tarefas em tal semana;
- qual membro atrasou mais tarefas;
- qual equipe (área **ou** projeto) tem o maior índice de tarefas no prazo.

O foco é a pessoa: as contagens de tudo que ela faz no sistema. Área e projeto são agrupamentos secundários.

## 2. Objetivos, não objetivos, antiobjetivos

**Objetivos**
- Aba **Montar** em Relatórios: agrupar por pessoa, área ou projeto; escolher colunas, filtros e ordenação; ver a tabela; baixar CSV.
- Salvar o relatório montado com um nome; abrir de novo depois; fixar como atalho no topo de Relatórios.
- Filtro por **classe de projeto** no montador e na tela **Projetos**.
- As quatro miudezas da revisão final da 35a (seção 7).

**Não objetivos**
- Contar requisitos (o usuário descartou em 04/12).
- Compartilhar relatório salvo com outras pessoas: cada relatório é só de quem o criou.
- Fontes de dados livres, SQL livre, fórmulas, gráficos.
- Portal BJ, CSAT, e-mail periódico com relatório.
- Lançar à mão atividades feitas fora do sistema.

**Antiobjetivos (seria falha mesmo funcionando)**
- Mostrar a quem consulta algo fora da sua alçada (gerente vendo outra área), ou nomes de tarefas, itens da Biblioteca e comentários: o relatório só tem **números** e nomes de pessoa, área e projeto.
- Um relatório salvo que, aberto meses depois, mostra o período em que foi salvo em vez do período atual quando a pessoa escolheu "Esta semana".
- Montador lento a ponto de travar a tela: a Konvex tem cerca de 30 pessoas, então calcular na memória como na 35a basta.

## 3. Abordagens consideradas

- **A. Montador de tarefas** (agrupamento por pessoa, área ou projeto; colunas só de tarefas). Barato, mas não cobre "quantidade de coisas que os membros fazem".
- **B. Montador geral** (o dado de partida pode ser projetos, pessoas, capacitações..., cada um com colunas e filtros próprios). Cerca de três vezes o trabalho; cada fonte pede regra de alçada própria; as perguntas do usuário não pedem isso.
- **C. Sem montador** (só colunas novas nas abas da 35a e "lembrar filtros"). Não é montar e salvar; cada pergunta nova vira sessão.

**Escolhida (usuário, 04/12): A ampliada.** O montador de tarefas da A, e quando o agrupamento é por pessoa entram também colunas de outras fontes (aprovações, projetos, capacitações, reuniões, Biblioteca, comentários). Uma rota de cálculo só, sem catálogo genérico de fontes.

## 4. O que o usuário decidiu (04/12)

- Agrupar por **pessoa, área ou projeto**, escolhido ao montar ("equipe" = área ou projeto). Por área, cada linha só com os projetos da própria área, sem somar as subáreas.
- Colunas: todas as da seção 5.2, **menos requisitos**.
- "Com atraso" e "Atrasadas hoje" separadas.
- Salvar com nome, cada relatório só de quem criou, fixar como atalho no topo de Relatórios.
- Filtro por classe também na tela Projetos; as miudezas da 35a entram.

## 5. Como funciona

### 5.1 Tela (front)

Nova aba **Montar** em Relatórios (`?visao=montar`), em componente com `lazy()` (orçamento de entrada apertado: 84,5/85 KB).

```
Relatórios  [Contribuição] [Alocação] [Resumo] [Montar]
Fixados: [Atrasos da semana] [Entregas por projeto]          (botões; some sem fixados)

Meus relatórios: [Escolher v]   [Novo]
Agrupar por: (•) Pessoa ( ) Área ( ) Projeto
Período [Esta semana v]  Área [todas v]  Projeto [todos v]  Classe [todas v]  Pessoa [todas v]
Colunas: [x] Concluídas [x] Com atraso [x] Atrasadas hoje [ ] No prazo ...
                         [Salvar] [Salvar como...] [Fixar] [Excluir] [Baixar CSV]
Pessoa        Concluídas  Com atraso  Atrasadas hoje
Ana Souza          7          1            0
```

- Os atalhos "Fixados" aparecem acima das abas, em todas as abas de Relatórios; clicar abre a aba Montar com aquele relatório.
- Colunas que só valem por pessoa ficam escondidas (não só desmarcadas) quando o agrupamento é área ou projeto; ao voltar para pessoa, voltam as escolhas anteriores.
- O filtro Pessoa só aparece quando o agrupamento é por pessoa.
- Tabela pelo componente `Table` (ordenar pela coluna; o primeiro clique numa coluna numérica ordena do maior para o menor, seção 7). Linha de pessoa com avatar; quem saiu da EJ aparece com o selo que a Contribuição já usa.
- Sem colunas marcadas: mensagem pedindo ao menos uma; o botão Salvar fica desabilitado.
- Responsivo, claro e escuro, visual Halo; nunca "·" nos textos.

### 5.2 Colunas

Período = o intervalo escolhido (`de`..`ate`, dias de São Paulo, como na 35a). "Foto de hoje" = independe do período, o rótulo deixa claro ("hoje").

Colunas de tarefas (valem para pessoa, área e projeto). Tarefas fora da lixeira, de projetos da alçada que passam nos filtros. Por pessoa, conta as tarefas em que ela é responsável (cada responsável conta a tarefa inteira, como na 35a); por área, a área do projeto; por projeto, o projeto.

| Coluna | Regra |
| --- | --- |
| Concluídas | `data_conclusao` no período |
| Com atraso | Concluídas no período com dia da conclusão depois do dia do prazo |
| No prazo (%) | Concluídas no período no prazo ÷ concluídas no período; sem concluídas = "–" (igual à 35a) |
| Atrasadas hoje | Foto de hoje: abertas (nem concluídas nem em análise) com prazo antes de hoje |
| Em análise hoje | Foto de hoje: status `analise` |
| Abertas hoje | Foto de hoje: nem concluídas nem em análise |
| Horas estimadas | Soma de `horas_estimadas` das concluídas no período; nenhuma com horas = "–" |

Colunas só por pessoa:

| Coluna | Regra |
| --- | --- |
| Aprovou | Eventos `aprovada` do histórico (`tarefa_eventos`) com autor = pessoa, no período, de tarefa de projeto da alçada (evento com projeto já excluído, `projeto_codigo` nulo, conta só para `relatorios.verTodos`, porque a área não é mais conhecida; decisão do Claude). Histórico existe desde 29/11/2026: a dica da coluna diz "desde 29/11/2026" |
| Projetos | Igual à 35a: projetos não gerais da alçada em que a pessoa esteve na equipe em algum dia do período |
| Liderou | Igual à 35a |
| Deu capacitação | Igual à 35a (capacitações contam inteiras, sem alçada) |
| Assistiu capacitação | Igual à 35a |
| Reuniões | Reuniões com data no período em que a pessoa é participante ou quem criou (contam inteiras, sem alçada, como capacitações) |
| Itens na Biblioteca | Itens com autor = pessoa e `criado_em` no período (contam inteiros, sem alçada; só o número, nunca título ou sigilo) |
| Comentários | Comentários com autor = pessoa no período, em tarefas fora da lixeira de projetos da alçada |

### 5.3 Linhas

- **Por pessoa:** as mesmas regras de quem aparece da Contribuição (35a): teve período na alçada no intervalo; com `relatorios.verTodos`, também quem teve qualquer número diferente de zero. Com filtro de área ou projeto, só aparece quem tem algum número nas colunas escolhidas **ou** esteve na equipe do projeto filtrado / teve período na área filtrada no intervalo.
- **Por área:** áreas da alçada. Inativas só aparecem se tiverem algum número (mesma regra adotada para o Resumo na seção 7). Cada linha conta **só os projetos ligados direto àquela área**; a área-mãe não soma as subáreas, e nenhuma tarefa conta em duas linhas (usuário, 04/12). Com `relatorios.verTodos`, linha "Sem área" para projetos sem área, se tiver algum número.
- **Por projeto:** projetos da alçada que passam nos filtros, inclusive gerais; aparecem os que têm algum número **ou** cujo intervalo `dataInicio`..`dataFim` cruza o período (não há histórico de status; decisão do Claude). Nome do projeto é visível a todo logado desde a 27a (cartão), então pode aparecer.
- Filtros (área, projeto, classe, pessoa) recortam as tarefas e as linhas. Área filtrada inclui as subáreas (igual à alçada). A classe recorta as colunas de tarefas, aprovou e comentários (que dependem de projeto) e Projetos/Liderou; as colunas sem projeto (capacitações, reuniões, Biblioteca) não mudam com filtro de área, projeto ou classe, e o rodapé da tabela diz isso quando houver um desses filtros e alguma dessas colunas.

### 5.4 Alçada e permissões

- Quem monta: quem já tem `relatorios.verTodos` ou `relatorios.verDaArea` (sem permissão nova). Alçada = `alcadaDe` da 35a.
- Filtro de área, projeto ou pessoa que não existe mais ou ficou fora da alçada (por exemplo, a pessoa trocou de cargo): a consulta **ignora** esse filtro e devolve `filtrosIgnorados: [{ filtro, motivo: "inexistente" | "foraDaAlcada" }]`; a tela avisa ("O filtro de projeto não vale mais e foi ignorado"). Nunca devolve números de fora da alçada: o recorte pela alçada vale sempre. (Decisão do Claude: um relatório salvo não quebra por mudança de cargo.)
- Relatório salvo guarda as escolhas, nunca os números. Se a pessoa perde a permissão, os salvos continuam guardados mas a consulta dá 403 como na 35a; os atalhos não aparecem sem a aba Relatórios.

### 5.5 Back

- **Rota de cálculo:** `GET /relatorios/montar?agrupar=pessoa|area|projeto&colunas=a,b,c&de&ate&area&projeto&classe&pessoa`. Datas igual à 35a (`lerIntervalo`, até 5 anos). `agrupar` ou coluna desconhecida = 400 com o valor errado na mensagem. Coluna só por pessoa com outro agrupamento = 400 `COLUNA_SO_POR_PESSOA`. Resposta: `{ de, ate, agrupar, colunas, linhas: [{ codigo, nome, foto?, naEj?, ...valores }] }`. Só calcula as colunas pedidas (para não ler eventos, comentários etc. sem precisar).
- **Cálculo:** função pura em `domain/service/relatorios.ts` (ou arquivo irmão `relatorioMontado.ts`), reaproveitando `projetosDaAlcada`, `contarPessoa`, `noPrazo`, `atrasadaHoje`. A Contribuição passa a usar as mesmas funções, sem mudar o resultado (testes da 35a seguem passando).
- **Carga:** `ConsultarRelatorios.carregar` ganha o que falta (classe e status ativo do projeto; reuniões; itens da Biblioteca; comentários; eventos `aprovada`), carregado só quando a coluna é pedida. Repositórios ganham métodos de contagem por autor no intervalo onde faltar (interface + memória + banco).
- **Salvos:** migração **040** cria `relatorios_salvos (codigo uuid PK, dono_codigo uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE, nome varchar(80) NOT NULL CHECK nome não vazio, config jsonb NOT NULL, fixado boolean NOT NULL DEFAULT false, criado_em, atualizado_em, UNIQUE (dono_codigo, nome))`.
  - `config` = `{ agrupar, colunas[], periodo: { tipo: "semana"|"mes"|"semestre"|"semestrePassado"|"ano"|"anoPassado" } | { tipo: "datas", de, ate }, filtros: { area?, projeto?, classe?, pessoa? }, ordem?: { coluna, sentido } }`, validado no back (`RelatorioSalvo.ts`, mesmas mensagens da rota de cálculo). Período relativo é guardado pelo nome e convertido na tela ao abrir.
  - Rotas: `GET /relatorios/salvos` (só os da pessoa), `POST /relatorios/salvos`, `PUT /relatorios/salvos/:codigo` (nome, config, fixado), `DELETE /relatorios/salvos/:codigo`. Relatório de outra pessoa = 404. Nome repetido = 409 `RELATORIO_NOME_REPETIDO`. Até 30 por pessoa (400 `LIMITE_DE_RELATORIOS`); até 6 fixados (400 `LIMITE_DE_FIXADOS`).
  - Caso de uso `useCases/relatorios/GerirRelatoriosSalvos.ts`; repositório novo = interface + memória + banco + factories.
- **Projetos por classe:** `GET /projetos` não precisa mudar se a tela filtrar a lista já carregada (o cartão já traz `classe`). Decisão do construtor.

### 5.6 Front

- `src/services/relatorios.js` ganha `montar(params)` e CRUD dos salvos.
- `src/lib/relatorioMontado.js` (puro, com teste em `test/`): colunas e rótulos, quais são só por pessoa, conversão do período salvo em datas (reaproveitar `src/lib/periodo.js`), montar a query, CSV (reaproveitar o da 35a).
- `components/relatorios/Montar.jsx` com `lazy()`; atalhos fixados em `Estrategia.jsx`.
- Memória de tela (`useCarregar`) com `{ chave }` que inclui a pessoa e todas as escolhas; salvos guardados junto com `me` (lição da 28b: memória de tela sobrevivendo à troca de conta).
- Filtro Classe em Projetos, ao lado de Tipo e Área, só com as classes que aparecem na lista; volta a "todas" se a classe sumir (como a área, 33d).

## 6. Testes

- Back: função pura (cada coluna, cada agrupamento, filtros, alçada de gerente, inativas, foto de hoje, lixeira), rota (400/403/404/409, colunas só por pessoa), salvos (dono, limites, nome repetido, troca de conta), integração com PostgreSQL da migração 040 e das contagens novas (UTC e `TZ=America/Sao_Paulo`).
- Front: `relatorioMontado.js` e período relativo; e2e `relatorios-35b.mjs` (montar por pessoa, salvar, fixar, abrir pelo atalho, troca de conta na mesma aba não mostra salvos de outra pessoa, gerente não vê outra área, 375 px escuro, CSV); levantamento de 52 telas.
- Pedir ao revisor final: troca de conta na mesma aba, datas com horário vindas da tela, "dá para fazer pela tela?".

## 7. Miudezas da 35a que entram

1. CSV da Contribuição baixa só as linhas que passam na busca da tabela (e o do montador também).
2. Resumo: projetos de áreas inativas entram nos totais e agora também na tabela por área (linha da área inativa aparece quando tem algum número).
3. Alocação: cabeçalho "Pessoa" fixo ao rolar no celular.
4. Primeiro clique numa coluna numérica ordena do maior para o menor (no `Table`, para todas as tabelas com colunas numéricas).

## 8. Deixado ao construtor

- Nome exato dos arquivos e se o cálculo fica em `relatorios.ts` ou num arquivo irmão.
- Como carregar só o necessário por coluna.
- Ordem padrão (primeira coluna marcada, do maior para o menor) e rótulos exatos das dicas.
- Publicação: backup, back e front juntos, `Migração aplicada: 040_relatorios_salvos.sql`, `GET /api/relatorios/montar` 401.
