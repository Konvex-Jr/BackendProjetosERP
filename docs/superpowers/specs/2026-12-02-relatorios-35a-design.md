# Sessão 35a: Relatórios de contribuição, alocação e resumo

Data: 02/12/2026. A sessão 35 foi dividida (usuário, 02/12): **35a = visões prontas** (este documento); **35b = relatórios montáveis e salvos, consultas fixadas, filtro por classe de projeto**. Portal BJ e CSAT foram para os Opcionais (usuário, 02/12).

## 1. Intenção

A gestão quer responder, com dados, três perguntas que hoje não consegue:

1. **Quem mais ajudou a EJ** num período. Serve, por exemplo, para escolher quem levar a um evento e para reconhecer quem entregou.
2. **Como cada pessoa esteve alocada** ao longo do ano, mês a mês. Serve para achar picos e vazios e para distribuir trabalho.
3. **O que aconteceu na semana ou no mês**, e se as áreas estão cumprindo prazo.

O sistema **só mostra os números**. Não há pontuação, peso ou ranking único. A diretoria interpreta (usuário, 02/12).

## 2. Objetivos, não objetivos e antiobjetivos

- Objetivos: três abas novas em Relatórios (Contribuição, Alocação, Resumo), com os números calculados no servidor e recortados pela alçada de quem consulta. Duas permissões novas na grade de Configurações.
- Não objetivos: montar relatórios livres, salvar e fixar consultas, filtrar por classe (35b). Portal BJ e CSAT. E-mail com resumo periódico.
- Antiobjetivos:
  - Nota ou pontuação.
  - Números que mudam conforme os projetos que a pessoa abre (gerente e diretor veriam totais diferentes para a mesma alçada).
  - Mostrar nome de tarefa ou detalhe de projeto a quem não abre o projeto.
  - Horas em branco contadas como 0.

## 3. Abordagens consideradas

1. **O servidor calcula, a tela só mostra (escolhida pelo usuário).** Rotas novas com consultas agregadas no banco. Os números saem iguais para todos com a mesma alçada, e as consultas são leves para cerca de 30 pessoas.
2. A tela calcula a partir das listas que já carrega. Descartada: teria de baixar todo o histórico de tarefas, e os números dependeriam dos projetos que cada pessoa abre.
3. Tabela de resumo atualizada pelo agendador. Descartada: exagero para o tamanho da Konvex, e os números ficariam atrasados em até um dia.

## 4. Quem vê o quê (alçada)

Duas permissões novas no catálogo (`catalogoPermissoes.ts`, grupo "Gestão"):

| Chave | Rótulo | Padrão |
| --- | --- | --- |
| `relatorios.verTodos` | Relatórios de toda a EJ | Presidente e diretores (entra em `SO_DIRETORIA`) |
| `relatorios.verDaArea` | Relatórios da própria área | Gerentes (`PADRAO_GERENTE`; presidente e diretores também, mas `verTodos` prevalece) |

- Quem não tem nenhuma das duas não vê as abas novas. As rotas novas respondem 403.
- A aba "Geral" (a tela de hoje) segue com `estrategia.ver`, sem mudança.
- **Alçada da área:** a área do **cargo mais alto** de quem consulta (`usuario.cargo.codigoArea`, a mesma origem das permissões do grupo Gestão em `permissoesEfetivas.ts`; não `cargoNosProjetos`, que é só da árvore de Projetos e deixaria o gerente de Marketing com tabelas vazias) **mais todas as subáreas**, por descida recursiva em `areas.area_pai_codigo` (a 032 já tem um `WITH RECURSIVE` assim). Assim o gerente de Projetos vê também a Inovação. Com `verDaArea` vindo de um cargo e outro cargo em área diferente, vale só a área do cargo mais alto (Claude, 02/12). Sem área do cargo, a alçada fica vazia: as tabelas aparecem vazias, sem erro.
- **Com `verDaArea` (sem `verTodos`):**
  - **Pessoas listadas:** quem teve período (`periodos_area`) numa área da alçada que cruza o período consultado.
  - **Números de tarefas, projetos e liderança:** contam só projetos cuja área está na alçada, o geral da área incluído.
  - **Capacitações:** contam inteiras, porque não são de área.
  - **Resumo:** só tarefas de projetos da alçada; a tabela por área mostra só as áreas da alçada.
- **Com `verTodos`:** todas as pessoas com atividade ou período no intervalo, e todos os projetos.
- Os números são agregados, sem nome de tarefa nem de projeto. Por isso não passam pela regra `acessoAoProjeto`: quem tem `verTodos` vê os totais de todos os projetos.

Migração **039**:
- Acrescenta `relatorios.verTodos` aos cargos e conjuntos que hoje têm `projetos.abrirTodos`.
- Acrescenta `relatorios.verDaArea` aos que têm `estrategia.ver`.
- Cria a tabela de lideranças (seção 6).

Os padrões (`SO_DIRETORIA`, `PADRAO_GERENTE`) mudam em `catalogoPermissoes.ts` e no script de dados fictícios, não na migração.

O presidente confere a grade depois da publicação.

## 5. As três abas

O seletor de período é o `SeletorPeriodo` da 32b (`usePeriodo`, `src/lib/periodo.js`). A lista de períodos passa a aceitar opções por tela, e Relatórios acrescenta "Este semestre" e "Semestre passado": janeiro a junho e julho a dezembro. O período escolhido vale para Contribuição e Resumo. Alocação usa um seletor de ano. As datas seguem o padrão do sistema: dia de São Paulo, intervalo `de` a `ate` inclusivo.

### 5.1 Contribuição: `GET /relatorios/contribuicao?de&ate`

Uma linha por pessoa, com estas colunas:

| Coluna | Cálculo |
| --- | --- |
| Concluídas | Tarefas fora da lixeira, com `data_conclusao` no intervalo, em que a pessoa é responsável. Cada responsável conta a tarefa inteira |
| No prazo | % das concluídas acima com `data_conclusao` ≤ prazo (dia). Sem concluídas = "–" |
| Horas estimadas | Soma de `horas_estimadas` das concluídas que têm o campo. Nenhuma com o campo = "–" (nunca 0) |
| Projetos | Projetos não gerais em que a pessoa esteve na equipe em algum dia do intervalo (`projeto_membros` com entrada e saída) |
| Liderou | Projetos não gerais que a pessoa liderou em algum dia do intervalo (tabela da seção 6) |
| Deu capacitação | Capacitações com data no intervalo em que a pessoa é instrutora |
| Assistiu | Capacitações com data no intervalo com presença marcada como `true` |

- **Projetos gerais:** contam em Concluídas, No prazo e Horas; não contam em Projetos nem em Liderou.
- **Quem aparece:** quem tem algum número diferente de zero no intervalo ou teve período na alçada, inclusive quem já saiu da EJ. A tela tem a opção "Só quem está na EJ hoje", ligada por padrão.
- **Interação:** o cabeçalho ordena (componente `Table`, padrão: Concluídas, decrescente) e o nome abre o perfil.
- **CSV:** o botão "Baixar CSV" gera o arquivo na própria tela, a partir das linhas mostradas (separador `;`, UTF-8 com BOM para o Excel).
- **Resposta:** `{ de, ate, pessoas: [{ codigo, nome, foto, naEj, concluidas, noPrazo, horasEstimadas, projetos, liderou, deuCapacitacao, assistiu }] }`. `noPrazo` e `horasEstimadas` podem vir nulos.

### 5.2 Alocação: `GET /relatorios/alocacao?ano&medida`

- `medida = concluidas` (padrão): tarefas concluídas por mês, na mesma regra da Contribuição.
- `medida = projetos`: projetos não gerais em que a pessoa esteve na equipe em algum dia do mês.
- Uma linha por pessoa (mesma regra de quem aparece, aplicada ao ano), 12 colunas e o Total. Meses futuros aparecem como "–". O mês atual fica em destaque.
- O tom da célula fica mais forte com o número, para achar picos e vazios. Use as cores do design system Konvex Jr, legíveis no claro e no escuro. O número sempre aparece; a cor não é o único sinal.
- No celular a tabela rola na horizontal, com o nome fixo.
- Resposta: `{ ano, medida, pessoas: [{ codigo, nome, foto, naEj, meses: [12 números ou null], total }] }`.

### 5.3 Resumo: `GET /relatorios/resumo?de&ate`

Totais do intervalo, tirados de `tarefa_eventos` (`em` convertido ao dia de São Paulo) e de `tarefas`:

| Cartão | Cálculo |
| --- | --- |
| Criadas | Eventos `criada` no intervalo |
| Concluídas | Tarefas fora da lixeira com `data_conclusao` no intervalo |
| Atrasadas agora | Abertas (nem concluídas nem em análise), fora da lixeira, com prazo antes de hoje. É uma foto de hoje, independe do período, e o rótulo deixa isso claro |
| Enviadas à análise | Eventos `enviada_analise` |
| Aprovadas | Eventos `aprovada` |
| Devolvidas | Eventos `devolvida` |

- **Tabela por área:** Concluídas, No prazo (%) e Atrasadas agora, uma linha por área ativa da alçada. A área de cada tarefa é a área do projeto.
- **Projetos sem área:** existem projetos de cliente antigos sem área, apesar de a área ser obrigatória ao criar desde a 31b. Esses ficam numa linha "Sem área", visível só a quem tem `verTodos`.
- **Resposta:** `{ de, ate, totais: {...}, areas: [{ codigo, nome, concluidas, noPrazo, atrasadas }] }`.
- **Histórico curto:** o histórico de eventos existe desde a 32b (29/11/2026); antes disso só há a carga da 033, em que `criada` leva a data de início da tarefa (não há data de criação). Quando o período começa antes de 29/11/2026, a tela mostra uma nota curta: antes dessa data, "Criadas" conta pela data de início, e análise, aprovação e devolução não são contadas. (Claude, 02/12.)

### 5.4 Tela

```
Relatórios   [Geral] [Contribuição] [Alocação] [Resumo]        Período: [Este semestre v]
```

- As abas usam `?visao=` na URL (padrão das outras telas), e cada uma carrega só quando aberta (`useCarregar` com `{ chave }` que inclua período, medida e pessoa).
- Ao trocar de pessoa, a memória da tela é limpa (lição da 28b).
- As abas aparecem conforme as permissões, e a tela abre na primeira que a pessoa pode ver.
- O item do menu "Relatórios" aparece para quem tem `estrategia.ver` **ou** uma das permissões novas. Hoje o item de menu aceita uma `permissao` só (`source/modulos/registro.ts`): passa a aceitar "qualquer uma de", e a guarda de rota do front (`situacaoDaSecao`) segue o menu.
- Visual Halo, claro e escuro, responsivo, sem "·" nos textos.

## 6. Histórico de liderança

Hoje só existe `projetos.lider_codigo` (o líder atual). Migração 039:

- Cria `liderancas_projeto (codigo, projeto_codigo, usuario_codigo, inicio date, fim date null)`, com fim exclusivo, no mesmo padrão da troca de cargo da 32a. FKs `ON DELETE CASCADE` no projeto.
- **Carga inicial:** uma linha por projeto com líder, com início em `data_inicio` do projeto e fim nulo. Para o passado, isso aproxima: quem liderou antes de uma troca não aparece. (Claude, proposto ao usuário em 02/12; mudar se ele discordar.)
- **Daqui em diante:** toda gravação que muda `lider_codigo` fecha a linha aberta (fim = hoje) e abre outra (início = hoje), na mesma transação. Isso vale para criar projeto, editar e trocar líder pela equipe; o construtor deve achar todos os caminhos que gravam o líder. Trocar e destrocar no mesmo dia não pode gerar linha com início = fim.
- O repositório em memória faz o mesmo (lição da 32a: memória e banco divergem).

## 7. Restrições

- Camadas do back: um caso de uso só, `useCases/relatorios/ConsultarRelatorios.ts`, e rotas `RelatoriosRoutes`.
- Repositório novo = interface + memória + banco + as duas factories. As consultas agregadas podem ficar num repositório de leitura próprio (`RelatorioRepository`).
- Mensagens de erro em `mensagensDeErro.ts`. Período inválido ou maior que 5 anos = 400 `PERIODO_INVALIDO`. Ano fora de 2020 até o ano que vem = 400. `medida` desconhecida = 400.
- **Datas:** "Concluídas no prazo" compara dias, não horários. A tela manda datas ao meio-dia (lição da 24a). Testar também com `TZ=America/Sao_Paulo`.
- Swagger, `docs/GUIA_DE_USO.md` (seção Relatórios) e seção 3 do doc 06 (permissões) atualizados no mesmo PR.
- **Front:**
  - serviço `src/services/relatorios.js`;
  - cálculos puros em `src/lib/relatorios.js` (CSV, tom da célula, rótulos "–"), com teste em `test/*.test.js`;
  - orçamento do pacote de entrada apertado (84,5/85 KB): as abas novas ficam em componentes com `lazy()`, fora do pacote de entrada.
- **e2e `e2e/relatorios-35a.mjs`:**
  - diretor vê toda a EJ;
  - gerente vê só a área e as subáreas, e não vê números de projeto de outra área;
  - membro sem permissão não vê as abas;
  - troca de conta na mesma aba (diretor para gerente) não mostra dados velhos;
  - CSV baixa;
  - 375 px no escuro.

  O levantamento das 52 telas continua passando.

## 8. Fica a cargo do construtor

- SQL exato das agregações e índices, se algum fizer falta (medir com os dados fictícios; não criar índice sem necessidade).
- Escala de cor da Alocação, dentro do design system.
- Texto exato das notas e dos rótulos, seguindo o tom das telas atuais.
- Dados fictícios: incluir lideranças trocadas, capacitações dadas e assistidas e tarefas concluídas em meses diferentes, para que as três abas tenham o que mostrar.
