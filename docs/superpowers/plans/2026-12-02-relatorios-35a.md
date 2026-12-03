# Sessão 35a: Relatórios (contribuição, alocação, resumo) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** três abas novas em Relatórios (Contribuição, Alocação, Resumo) com números calculados no servidor e recortados pela alçada, mais o histórico de liderança dos projetos.

**Architecture:** o back carrega os dados crus pelos repositórios (tarefas, projetos, capacitações, períodos, eventos, lideranças) e calcula tudo numa função pura em `domain/service/relatorios.ts`. Assim a memória e o banco usam a mesma lógica (lição da 32a). São cerca de 30 pessoas, então carregar as listas é barato, como já faz `ConsultarOcupacao`. O front só mostra, em componentes `lazy()`.

**Tech Stack:** Express + TypeScript + `pg` (back, Jest); React 18 + Vite (front, `node:test`); Playwright nos e2e.

**Spec:** `docs/superpowers/specs/2026-12-02-relatorios-35a-design.md` (ler inteiro antes de qualquer tarefa).

## Global Constraints

- Mensagens e textos em português do Brasil; **nunca "·" nos textos das telas**.
- Datas: dia de São Paulo (`shared/datas.ts`: `hoje`, `noDia`); intervalo `[de, ate]` inclusivo; "no prazo" compara dias (`dataConclusao` ≤ `dataFim`, por dia).
- Erros: `ErroValidacao` 400 com código, mensagens em `mensagensDeErro.ts`; 403 sem permissão (`ErroProibido`).
- Período inválido, `de > ate` ou intervalo > 5 anos = 400 `PERIODO_INVALIDO`; `ano` fora de 2020 até o ano que vem = 400 `ANO_INVALIDO`; `medida` fora de `concluidas|projetos` = 400 `MEDIDA_INVALIDA`.
- Permissões: `relatorios.verTodos` ("Relatórios de toda a EJ") e `relatorios.verDaArea` ("Relatórios da própria área"), grupo "Gestão".
- Horas sem dado = `null` na API e "–" na tela, nunca 0.
- Front: telas responsivas só em `src/styles/responsive.css`, claro e escuro, visual Halo; orçamento do pacote de entrada 85 KB (`npm run build && npm run orcamento`).
- Antes de cada commit: `npm run lint && npm run format:check` (sem pipe) nos repos tocados. Commits em português, Conventional Commits, escopo `projetos` (back) e `ui` (front), rodapé `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (nunca "Sonnet").
- API de dev reconstruída depois de cada mudança do back antes do e2e: `KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`.

## Review Focus

1. **Gerente com cargo fora da árvore de Projetos** (ex.: Gerente de Marketing): a alçada é a área do `usuario.cargo` mais as subáreas, não vazia. Teste na Task 3.
2. **Tarefa de projeto de outra área com responsável da minha área:** com `verDaArea`, ela não conta para o gerente. A pessoa aparece, mas sem esse número. Teste na Task 3.
3. **Troca de líder duas vezes no mesmo dia:** não cria linha com `inicio = fim` e o histórico continua coerente. Teste na Task 2.
4. **Troca de conta na mesma aba** (diretor e depois gerente): a tela não mostra números do diretor. É a chave da memória com `me`. Passo no e2e da Task 6.
5. **Tarefa na lixeira ou reaberta:** não conta como concluída (`data_conclusao` volta a nulo ao reabrir; a lixeira é filtrada). Teste na Task 3.

---

### Task 1: Permissões, menu "qualquer uma de" e migração 039

**Files:**
- Modify: `source/shared/seguranca/catalogoPermissoes.ts` (enum, catálogo com rótulo e descrição, `SO_DIRETORIA` ganha `RELATORIOS_VER_TODOS`)
- Modify: `source/modulos/registro.ts` (`ItemMenu.permissao?: Permissao | Permissao[]`, qualquer uma basta; item "estrategia" com `[ESTRATEGIA_VER, RELATORIOS_VER_TODOS, RELATORIOS_VER_DA_AREA]`; `permissoes` do módulo painel com as duas novas)
- Create: `migrations/039_relatorios.sql`
- Modify: script de dados fictícios (padrões dos cargos de gestão com as novas)
- Test: `test/catalogoPermissoes.test.ts`, teste do menu existente (procurar `menuDoUsuario` em `test/`), `test/integracao/migracao039.int.ts`

**Interfaces:**
- Produces: `Permissao.RELATORIOS_VER_TODOS = "relatorios.verTodos"`, `Permissao.RELATORIOS_VER_DA_AREA = "relatorios.verDaArea"`; tabela `liderancas_projeto (codigo uuid PK default gen_random_uuid(), projeto_codigo uuid NOT NULL REFERENCES projetos ON DELETE CASCADE, usuario_codigo uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE, inicio date NOT NULL, fim date NULL, CHECK (fim IS NULL OR fim > inicio))` e índice único parcial de uma linha aberta por projeto (`WHERE fim IS NULL`).

- [ ] **Step 1: Testes que falham**
  - Catálogo: `PADRAO_DIRETOR` contém as duas; `PADRAO_GERENTE` contém `relatorios.verDaArea` e não `relatorios.verTodos`; `PADRAO_MEMBRO` nenhuma.
  - Menu: pessoa só com `relatorios.verDaArea` vê o item "Relatórios" (`/estrategia`); pessoa sem nenhuma das três não vê.
  - `migracao039.int.ts` (migrar até a 038, preparar, aplicar a 039; não usar repositório nem catálogo atuais, lição da 32b):
    - cargo com `projetos.abrirTodos` ganha `relatorios.verTodos`;
    - cargo com `estrategia.ver` ganha `relatorios.verDaArea`;
    - membro não ganha nenhuma das duas;
    - projeto com líder ganha uma linha aberta com `inicio = data_inicio`;
    - projeto sem líder e projeto geral ficam sem linha.
- [ ] **Step 2:** `npx jest test/catalogoPermissoes.test.ts` e `npx jest --runInBand --testMatch '**/test/integracao/migracao039.int.ts'` (com `DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5434/konvex_teste`). Esperado: FAIL.
- [ ] **Step 3:** implementar. A migração atualiza as tabelas de permissões dos cargos e `conjunto_permissoes` no mesmo formato que a 030 e a 032 usam (ler essas duas antes).
- [ ] **Step 4:** rodar os mesmos testes e `npm test`. Esperado: PASS.
- [ ] **Step 5:** commit `feat(permissoes): permissões de relatórios e tabela de lideranças`.

### Task 2: Histórico de liderança no repositório de projetos

**Files:**
- Modify: `source/domain/interfaces/ProjetoRepositoryInterface.ts`
- Modify: `source/infra/repository/database/ProjetoRepositoryDatabase.ts` (ponto em que grava `lider_codigo`, em `criar` e `editar`)
- Modify: `source/infra/repository/memory/ProjetoRepositoryMemory.ts`
- Create: `source/domain/entity/LiderancaProjeto.ts` (tipo simples)
- Test: `test/liderancasProjeto.test.ts` (memória) e `test/integracao/liderancas.int.ts` (banco)

**Interfaces:**
- Produces: `interface LiderancaProjeto { codigoProjeto: string; codigoUsuario: string; inicio: Date; fim: Date | null }`; `ProjetoRepositoryInterface.listarLiderancas(): Promise<LiderancaProjeto[]>`.

**Regra de sincronização (as duas versões, na mesma transação da gravação do projeto), com `dia = hoje()` de São Paulo:**
- **Líder não mudou:** nada.
- **Havia linha aberta de outro líder:**
  - se `inicio < dia`, fecha com `fim = dia`;
  - se `inicio = dia`, apaga a linha (a troca no mesmo dia não deixa rastro de zero dias).
- **Há líder novo:** abre uma linha com `inicio = dia`.
- **Projeto geral:** nunca tem linha.

- [ ] **Step 1: Testes que falham** (memória e banco, mesmos casos):
  - criar com líder A → uma linha aberta de A com início hoje;
  - editar trocando A por B num dia posterior (simular a linha de A com início anterior) → A fechada com `fim = hoje`, B aberta;
  - trocar A→B→A no mesmo dia → só uma linha aberta de A, nenhuma com `inicio = fim`;
  - tirar o líder → nenhuma linha aberta;
  - editar sem mudar o líder → linhas iguais.
- [ ] **Step 2:** rodar e ver FAIL.
- [ ] **Step 3:** implementar. Achar todos os caminhos que gravam o líder (`grep -rn "lider" source/useCases/projetos source/infra/repository`). Todos passam por `criar`/`editar` do repositório. Se algum gravar `lider_codigo` por SQL próprio, incluir.
- [ ] **Step 4:** `npm test` e a integração dos projetos. Esperado: PASS.
- [ ] **Step 5:** commit `feat(projetos): histórico de liderança dos projetos`.

### Task 3: Cálculo dos relatórios (função pura)

**Files:**
- Create: `source/domain/service/relatorios.ts`
- Test: `test/relatorios.test.ts`

**Interfaces:**
- Consumes: entidades `Tarefa`, `Projeto`, `Participacao`, `Capacitacao`, `PeriodoArea`, `Area`, `LiderancaProjeto` (Task 2).
- Produces:
  ```ts
  export interface Intervalo { de: Date; ate: Date } // dias (noDia)
  export interface Alcada { todas: boolean; areas: Set<string> } // areas = área do cargo + subáreas
  export function alcadaDe(usuario: UsuarioAutenticado, areas: Area[]): Alcada | null // null = sem permissão
  export interface DadosRelatorio {
      tarefas: Tarefa[]; projetos: Projeto[]; capacitacoes: Capacitacao[]; periodos: PeriodoArea[];
      liderancas: LiderancaProjeto[]; pessoas: { codigo: string; nome: string; foto: string | null; naEj: boolean }[];
      areas: Area[]; hoje: Date;
  }
  export interface LinhaContribuicao { codigo; nome; foto; naEj; concluidas: number; noPrazo: number | null; horasEstimadas: number | null; projetos: number; liderou: number; deuCapacitacao: number; assistiu: number }
  export function calcularContribuicao(d: DadosRelatorio, alcada: Alcada, i: Intervalo): LinhaContribuicao[]
  export type Medida = "concluidas" | "projetos";
  export interface LinhaAlocacao { codigo; nome; foto; naEj; meses: (number | null)[]; total: number }
  export function calcularAlocacao(d: DadosRelatorio, alcada: Alcada, ano: number, medida: Medida): LinhaAlocacao[]
  export interface Resumo { totais: { criadas; concluidas; atrasadasAgora; enviadasAnalise; aprovadas; devolvidas: number }; areas: { codigo: string | null; nome: string; concluidas: number; noPrazo: number | null; atrasadas: number }[] }
  export function calcularResumo(d: DadosRelatorio, eventos: { tipo: string; codigoProjeto: string; em: Date }[], alcada: Alcada, i: Intervalo): Resumo
  ```
  `noPrazo` é a porcentagem inteira, arredondada (0 a 100). Cálculos: tabelas das seções 5.1 a 5.3 do spec.

**Regras de alçada (seção 4 do spec):**
- **`todas`:** todos os projetos contam. Pessoas = quem tem número ≠ 0 ou teve período no intervalo.
- **Senão, projetos:** contam só os de `area?.codigo ∈ areas`.
- **Senão, pessoas:** quem teve período numa área de `areas` que cruza o intervalo.
- **Capacitações:** sempre inteiras.
- **Linha "Sem área" do Resumo:** só com `todas`.
- **`alcadaDe`:**
  - `relatorios.verTodos` → `{ todas: true }`;
  - `relatorios.verDaArea` → área de `usuario.cargo?.codigoArea` mais as descendentes por `areaPai` (sem cargo = conjunto vazio);
  - nenhuma das duas → `null`.

- [ ] **Step 1: Testes que falham** (`test/relatorios.test.ts`, entidades montadas com `test/fixtures.ts`):
  - `alcadaDe`: Gerente de Marketing → `areas` = {Marketing e subáreas}, não vazio; Gerente de Projetos → inclui Inovação (subárea); diretor → `todas`; membro → `null`.
  - Contribuição:
    - 2 concluídas no intervalo, 1 no prazo e 1 atrasada → `concluidas 2`, `noPrazo 50`;
    - tarefa reaberta (`dataConclusao` nula) não conta;
    - tarefa com 2 responsáveis conta 1 para cada.
  - Horas: nenhuma concluída com `horasEstimadas` → `null`; uma com 3 e outra sem → `3`.
  - Projetos e Liderou:
    - participação de 01/10 a 15/10 e intervalo de 16/10 a 31/10 → `projetos 0`;
    - intervalo de 10/10 a 20/10 → `projetos 1`;
    - projeto geral nunca conta em `projetos` nem em `liderou`, mas a tarefa dele conta em `concluidas`.
  - Capacitações: instrutor → `deuCapacitacao`; presença `true` → `assistiu`; presença `null` ou `false` → não conta.
  - **Review Focus 2:** com `verDaArea` de Projetos, tarefa de projeto de Marketing concluída por uma assessora de Projetos não entra; a pessoa aparece com `concluidas 0`.
  - **Review Focus 5:** tarefa concluída na lixeira não conta. O repositório já esconde a lixeira em `listar()`; o teste confere que o caso de uso usa esse método, ou a função recebe e ignora a tarefa marcada.
  - Alocação:
    - meses futuros do ano atual = `null`;
    - `medida projetos` conta o projeto no mês em que a participação cruza;
    - `total` = soma dos meses não nulos.
  - Resumo:
    - eventos `criada`, `enviada_analise`, `aprovada` e `devolvida` contados no intervalo pelo dia de São Paulo (evento às 01:00 UTC de 01/11 é dia 31/10 em SP);
    - `atrasadasAgora` ignora o intervalo;
    - área sem tarefas aparece com zeros;
    - "Sem área" só com `todas`.
- [ ] **Step 2:** `npx jest test/relatorios.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar com `TZ=UTC` e com `TZ=America/Sao_Paulo`. Esperado: PASS nos dois.
- [ ] **Step 5:** commit `feat(projetos): cálculo dos relatórios de contribuição, alocação e resumo`.

### Task 4: Caso de uso, rotas e documentação do back

**Files:**
- Modify: `source/domain/interfaces/TarefaEventoRepositoryInterface.ts` + versões memória e banco: `listarNoIntervalo(de: Date, ate: Date, tipos: string[]): Promise<{ tipo: string; codigoProjeto: string; em: Date }[]>`. No banco, filtrar por `em` com folga de um dia em cada ponta; o dia de SP fica com a função pura.
- Create: `source/useCases/relatorios/ConsultarRelatorios.ts` (`contribuicao(usuario, de, ate)`, `alocacao(usuario, ano, medida)`, `resumo(usuario, de, ate)`). Valida as entradas (Global Constraints), chama `alcadaDe` (`null` → `ErroProibido` com código `RELATORIOS_SEM_PERMISSAO`), carrega pelos repositórios e chama a Task 3. Para as pessoas, usar a lista de usuários existente; `naEj` por `STATUS_NA_EJ`.
- Create: `source/infra/http/routes/RelatoriosRoutes.ts`: `GET /relatorios/contribuicao?de&ate`, `GET /relatorios/alocacao?ano&medida`, `GET /relatorios/resumo?de&ate`. As datas são lidas com o `lerData` já usado nas rotas de ocupação. Respostas no formato das seções 5.1 a 5.3 do spec, com `de`/`ate` em `AAAA-MM-DD`.
- Modify: `source/modulos/registro.ts` (rotas no módulo painel), `mensagensDeErro.ts`, `source/infra/http/swagger.ts`, `docs/GUIA_DE_USO.md` (seção Relatórios), `docs/sistema/06_documento_do_sistema.md` (seção 3), `docs/PUBLICACAO.md` ("Publicação da sessão 35a": backup, back e front juntos, `Migração aplicada: 039_relatorios.sql`, `GET /api/relatorios/resumo` 401, presidente confere a grade)
- Modify: dados fictícios (troca de líder com data anterior, capacitações dadas e assistidas, concluídas em meses diferentes)
- Test: `test/http/relatorios.http.test.ts`

- [ ] **Step 1: Testes HTTP que falham:**
  - sem login → 401;
  - membro → 403 `RELATORIOS_SEM_PERMISSAO`;
  - diretor vê pessoas de duas áreas;
  - gerente de Projetos não vê número de projeto de Marketing;
  - `de` > `ate` → 400 `PERIODO_INVALIDO`;
  - intervalo de 6 anos → 400;
  - `ano=2019` → 400 `ANO_INVALIDO`;
  - `medida=x` → 400 `MEDIDA_INVALIDA`;
  - datas vindas como `2026-11-15T15:00:00.000Z` (meio-dia local da tela) caem no dia 15.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npm test`, `npm run test:integracao` (UTC e `TZ=America/Sao_Paulo`), `npm run lint && npm run format:check`. Esperado: tudo verde.
- [ ] **Step 5:** commit `feat(projetos): rotas de relatórios` e commit separado `docs(projetos): relatórios no guia, no documento e na publicação`.

### Task 5: Front, base (serviço, cálculos, semestres)

**Files (repo `~/FrontendProjetosERP`):**
- Create: `src/services/relatorios.js` (`contribuicao({ de, ate })`, `alocacao({ ano, medida })`, `resumo({ de, ate })`, padrão de `src/services/ocupacao.js`)
- Create: `src/lib/relatorios.js`
- Modify: `src/lib/periodo.js` (`PERIODOS_RELATORIO` = os de hoje sem "Próximas 2 semanas" + `['semestre','Este semestre']`, `['semestrePassado','Semestre passado']`; `intervaloDoPeriodo` passa a entender os dois) e `src/components/SeletorPeriodo.jsx` (prop `opcoes`, padrão `PERIODOS`)
- Test: `test/relatorios.test.js`, `test/periodo.test.js` (existente)

**Interfaces:**
- Produces:
  - `csvContribuicao(linhas) -> string` (separador `;`, BOM `﻿`, cabeçalho "Pessoa;Concluídas;No prazo (%);Horas estimadas;Projetos;Liderou;Deu capacitação;Assistiu", nulo vira vazio, nome com `;` ou aspas escapado);
  - `textoNumero(v) -> string` (`null` → "–");
  - `tomDaCelula(valor, maximo) -> 0|1|2|3|4` (0 só para 0 ou nulo);
  - `antesDoHistorico(de) -> boolean` (`de` < `2026-11-29`).

- [ ] **Step 1: Testes que falham:**
  - `intervaloDoPeriodo('semestre', '2026-12-02')` → `{ de: '2026-07-01', ate: '2026-12-31' }`;
  - `('semestrePassado', '2026-03-10')` → `{ de: '2025-07-01', ate: '2025-12-31' }`;
  - CSV com nulo, com `;` e aspas no nome, e com BOM;
  - `tomDaCelula(0, 10) === 0`, `tomDaCelula(10, 10) === 4`, `tomDaCelula(null, 10) === 0`;
  - `antesDoHistorico('2026-11-28') === true`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npm test && npm run lint && npm run format:check` → PASS.
- [ ] **Step 5:** commit `feat(ui): base dos relatórios e semestres no seletor de período`.

### Task 6: Front, abas de Relatórios e e2e

**Files:**
- Modify: `src/pages/Estrategia.jsx`:
  - abas por `?visao=` (`geral`, `contribuicao`, `alocacao`, `resumo`);
  - "Geral" só com `pode('estrategia.ver')`; as novas com `pode('relatorios.verTodos') || pode('relatorios.verDaArea')`;
  - abre na primeira permitida.
- Create: `src/components/relatorios/Contribuicao.jsx`, `Alocacao.jsx`, `Resumo.jsx`. Cada uma com `lazy()` em `Estrategia.jsx` e `useCarregar(..., deps, { chave })`, com a chave incluindo `me`, período, ano e medida.
- Modify: `src/styles/components.css` (tons da Alocação no claro e no escuro, mês atual) e `src/styles/responsive.css` (tabela da Alocação rola com o nome fixo)
- Create: `e2e/relatorios-35a.mjs` (padrão dos e2e atuais: `e2e/playwright.mjs`, `parabensJaVisto()`)

**Detalhes de tela (seção 5 do spec):**
- **Contribuição:** `Table` com ordenação (padrão: Concluídas, decrescente), nome com `Avatar` e clique para o perfil, opção "Só quem está na EJ hoje" ligada e "Baixar CSV" (Blob + link; nome `contribuicao-AAAA-MM-DD-a-AAAA-MM-DD.csv`).
- **Alocação:** seletor de ano (de 2020 até o atual) e Tarefas concluídas/Projetos ativos; células com `data-tom` e número sempre visível.
- **Resumo:**
  - seis cartões, com "Atrasadas agora" rotulado como foto de hoje;
  - tabela por área;
  - nota quando `antesDoHistorico(de)`. Texto: "Antes de 29/11/2026, Criadas conta pela data de início da tarefa, e análise, aprovação e devolução não foram registradas."

- [ ] **Step 1: e2e que falha** (`e2e/relatorios-35a.mjs`):
  1. A diretora abre Relatórios, aba Contribuição, e vê pessoas de duas áreas.
  2. Baixa o CSV; o arquivo começa com o BOM e o cabeçalho.
  3. Na aba Alocação, troca para Projetos e vê o total.
  4. Na aba Resumo, com "Ano passado", vê a nota do histórico.
  5. Sai e entra como Gabi (gerente de Projetos) na mesma aba: não aparece pessoa só de Marketing.
  6. Membro: não vê as abas novas.
  7. 375 px no escuro: Alocação rola com o nome visível.
- [ ] **Step 2:** subir a stack de dev (API reconstruída), `API_URL=http://localhost:5002 npm run dados:ficticios` no back, Vite em `--port 4173 --strictPort` com `VITE_API_URL=http://localhost:5002`, rodar com `NODE_PATH=<scratchpad>/node_modules APP_URL=http://localhost:4173 API_URL=http://localhost:5002 node e2e/relatorios-35a.mjs`. Esperado: FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** e2e passa. Depois, `npm test && npm run lint && npm run format:check && npm run build && npm run orcamento` (≤ 85 KB) e o levantamento das 52 telas (`npm run e2e`) sem problema.
- [ ] **Step 5:** commit `feat(ui): abas de contribuição, alocação e resumo em Relatórios`.

### Task 7: Revisão final e fechamento

- [ ] Revisão da branch dos dois repos. Pedir ao revisor:
  - troca de conta na mesma aba;
  - "dá para fazer pela tela?";
  - datas com horário vindas da tela;
  - gerente com cargo fora de Projetos.
- [ ] Corrigir os achados, rodar tudo de novo e abrir os PRs (`gh pr create --base main --body-file`).
- [ ] Atualizar "Onde estamos" do `CLAUDE.md`, `.konvex/acompanhamento.md` e `.konvex/roteiro.md` (35a feita; 35b a seguir; Portal BJ e CSAT nos Opcionais), copiar o acompanhamento para `~/Downloads` e passar o passo a passo do upload.
