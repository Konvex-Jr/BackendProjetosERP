# Sessão 33a: cronograma do projeto (plano de implementação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cronograma do projeto por fases, com pausas e feriados da Konvex, horas estimadas, várias dependências e PDF em duas versões; prioridade das tarefas sai.

**Architecture:** Back guarda fases (`fases_projeto`), pausas (`pausas_konvex`), dependências (`tarefa_dependencias`) e os campos novos da tarefa (migração 035). O cronograma é **montado no front** por uma função pura (`src/lib/cronograma.js`) a partir de projeto, fases, tarefas e pausas; tela e PDF usam a mesma função. Sem rota de cronograma no back (o back não calcula dias úteis).

**Tech Stack:** Express + TypeScript + `pg` (back, `~/BackendProjetosERP`); React 18 + Vite + Bootstrap (front, `~/FrontendProjetosERP`); `node:test` no front, Jest no back; Playwright fora do projeto para e2e.

**Spec:** `docs/superpowers/specs/2026-11-30-cronograma-33-design.md` (ler antes de cada task).

## Global Constraints

- Nunca "·" nos textos das telas e do PDF; linha de fase = "FASE 2  Tutores e serviços  de 04/11 a 17/02  <entrega>".
- Visual do design system "Konvex Jr" (Inter, marinho, laranja só acento, sem emoji, logo `public/assets/logo-cor.webp`); claro e escuro; responsivo só em `src/styles/responsive.css`; 375 px sem rolagem horizontal da página.
- Erros: `ErroValidacao` 400, `ErroProibido` 403, `ErroConflito` 409; mensagens em `mensagensDeErro.ts` dizendo qual campo está errado; nunca 500 por entrada inválida.
- Regra nova só é conferida quando o campo muda (dado antigo não trava edição).
- Repositório novo = interface + memória + banco + método nas duas factories.
- Commits Conventional em português (`feat(projetos): ...`), até 72 caracteres, rodapé `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (nunca "Sonnet").
- Antes de cada commit: `npm run lint && npm run format:check` sem pipe, no repo mexido.
- Back: `npm test`; integração `DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5434/konvex_teste TZ=America/Sao_Paulo npm run test:integracao` (arquivo só: `npx jest --runInBand --testMatch '**/test/integracao/<arq>'`). Front: `npm test` (testes em `test/*.test.js`).
- PDF e tela: nunca telefone/e-mail de cliente; PDF sem nomes de pessoas.

## Review Focus

1. Tarefa com predecessora na lixeira, editada e salva: o vínculo continua (volta quando restaurar), para cada um dos vínculos. → Task 3, teste de repositório em memória e integração.
2. Front antigo em cache manda `prioridade` e `codigoDependencia` (código único): 200, prioridade ignorada, dependência gravada. → Task 3, teste HTTP.
3. Datas vindas da tela com horário (`2026-11-30T15:00:00Z`) e pausas `AAAA-MM-DD`: dia útil calculado no dia certo em São Paulo. → Task 6, teste com data ao meio-dia.
4. Troca de conta na mesma aba com o cronograma em memória: B não vê fases/pausas de A em cache. → Task 7, chave da memória com pessoa (`useCarregar` com `{ chave }`).
5. Fase excluída por outra pessoa enquanto a ficha da tarefa está aberta: gravar a tarefa com `codigoFase` que sumiu = 400 claro e a tela recarrega as fases. → Task 3 (teste) e Task 8 (tela).

---

### Task 1: Migração 035

**Files:**
- Create: `migrations/035_cronograma.sql`
- Test: `test/integracao/migracao035.int.ts` (modelo: `test/integracao/migracao034.int.ts`)

**Interfaces:**
- Produces: tabelas `fases_projeto(codigo uuid PK, projeto_codigo uuid FK projetos ON DELETE CASCADE, nome varchar(80) NOT NULL CHECK (btrim(nome) <> ''), entrega text NULL, cor varchar(9) NOT NULL, ordem int NOT NULL, UNIQUE(codigo, projeto_codigo))` + índice único `(projeto_codigo, lower(nome))`; `pausas_konvex(codigo uuid PK, nome varchar(80) NOT NULL, tipo text CHECK IN ('feriado','pausa'), inicio date, fim date, CHECK (fim >= inicio))`; `tarefa_dependencias(tarefa_codigo uuid FK tarefas ON DELETE CASCADE, depende_de_codigo uuid FK tarefas ON DELETE CASCADE, PK(tarefa_codigo, depende_de_codigo), CHECK (tarefa_codigo <> depende_de_codigo))`; colunas `tarefas.fase_codigo uuid NULL`, `tarefas.pronto_quando varchar(300) NULL`, `tarefas.horas_estimadas numeric(6,1) NULL CHECK (horas_estimadas > 0)`; FK `(fase_codigo, projeto_codigo) → fases_projeto(codigo, projeto_codigo)` (sem ação; o caso de uso solta as tarefas antes de apagar a fase).
- Remove: `tarefas.depende_de_codigo` (depois de copiar), `tarefas.prioridade`, tipo `prioridade_tarefa`.
- CHECK `tarefa_eventos_tipo_valido` recriado com os tipos de 033 + `'fase', 'pronto_quando', 'horas', 'dependencias'`.

- [ ] **Step 1: Teste de migração** (migra até 034, insere duas tarefas com `depende_de_codigo` e prioridade, migra até o fim, só então consulta):
  - `tarefa_dependencias` tem a linha copiada; coluna `depende_de_codigo` e tipo `prioridade_tarefa` não existem.
  - inserir evento `tipo='fase'` passa; `tipo='xyz'` falha.
  - inserir tarefa com `fase_codigo` de fase de outro projeto falha (FK composta).
  - `horas_estimadas = 0` falha.
- [ ] **Step 2:** Rodar, ver falhar.
- [ ] **Step 3:** Escrever a migração. Procurar no repo todo `depende_de_codigo` e `prioridade` de tarefa em SQL (repositórios, scripts, `dados:ficticios`, seeds) e anotar para a Task 3 (não quebrar build agora: a Task 3 troca os repositórios; esta task pode deixar o build do back quebrado só se for feita junto com a Task 3 pelo mesmo implementador; **recomendado: Tasks 1 e 3 no mesmo implementador**).
- [ ] **Step 4:** Rodar o teste de migração; passa. Aplicar no banco de dev (`konvex_dev` da stack 5434).
- [ ] **Step 5:** Commit `db(tarefas): migração 035 do cronograma`.

### Task 2: Pausas e feriados da Konvex (back)

**Files:**
- Create: `source/domain/entity/PausaKonvex.ts`, `source/domain/interfaces/PausaRepositoryInterface.ts`, `source/infra/repository/memory/PausaRepositoryMemory.ts`, `source/infra/repository/database/PausaRepositoryDatabase.ts`, `source/useCases/config/SalvarPausas.ts`
- Modify: as duas factories, `ConfiguracaoRoutes.ts`, `mensagensDeErro.ts`, `swagger.ts`
- Test: `test/salvarPausas.test.ts`, `test/http/pausas.test.ts`

**Interfaces:**
- Produces: `PausaKonvex { codigo: string; nome: string; tipo: "feriado" | "pausa"; inicio: Date; fim: Date }` (construtor valida nome 1 a 80 após trim, tipo, `fim >= inicio`; erro `PAUSA_INVALIDA` com o campo na mensagem); `PausaRepositoryInterface { listar(): Promise<PausaKonvex[]>; substituir(pausas: PausaKonvex[]): Promise<void> }` (ordem por `inicio`); `GET /pausas` (todo logado) → `[{ codigo, nome, tipo, inicio: "AAAA-MM-DD", fim: "AAAA-MM-DD" }]`; `PUT /config/pausas` corpo `{ pausas: [...] }` (exige `Permissao.CONFIG_ESTRUTURA`) → lista gravada.

- [ ] **Step 1: Testes**: `SalvarPausas` grava lista inteira e devolve ordenada; `fim < inicio` = 400 `PAUSA_INVALIDA`; nome vazio = 400; tipo `"ferias"` = 400; lista não-array = 400; HTTP: membro `GET /pausas` 200, membro `PUT /config/pausas` 403, sem login 401; datas da tela com horário (`2026-12-21T15:00:00Z`) gravam 21/12 (usar `lerData` como em `TarefaRoutes`).
- [ ] **Step 2:** Rodar; falham.
- [ ] **Step 3:** Implementar (padrão de `SalvarConfigAvisos`/`SalvarRegrasPrecificacao`).
- [ ] **Step 4:** `npm test`; passa.
- [ ] **Step 5:** Commit `feat(config): pausas e feriados da Konvex`.

### Task 3: Tarefa sem prioridade, com várias dependências e campos do cronograma (back)

Mesmo implementador da Task 1 (muda o tipo de `Tarefa`; o build só fecha com tudo junto).

**Files:**
- Modify: `source/domain/entity/Tarefa.ts`, `source/useCases/tarefas/{CriarTarefa,CriarTarefaInput,EditarTarefa,EditarTarefaInput,LixeiraTarefas}.ts`, `source/infra/repository/{database/TarefaRepositoryDatabase,memory/TarefaRepositoryMemory,memory/ColunaProjetoRepositoryMemory}.ts`, `source/infra/http/routes/TarefaRoutes.ts`, `source/domain/service/historicoTarefa.ts`, `source/domain/entity/EventoTarefa.ts`, `mensagensDeErro.ts`, `swagger.ts`, scripts de dados fictícios que usem prioridade/dependência
- Delete: `source/domain/enum/PrioridadeTarefa.ts`
- Test: `test/criarTarefa.test.ts`, `test/editarTarefa.test.ts`, `test/historicoTarefa.test.ts`, `test/lixeiraDependencia.test.ts`, `test/http/tarefas.test.ts`, `test/integracao/tarefas.int.ts` e os demais que usam o construtor

**Interfaces:**
- Produces (construtor novo, posicional; script para os 43 chamadores, lição da 32b):
  ```ts
  constructor(projeto, titulo, dataInicio, dataFim, status = PENDENTE, descricao = null, dataConclusao = null,
              dependeDe: string[] = [], responsaveis = [], checklist = [], codigo?, concluidaPor = null,
              criadaPor = null, coluna = null, cronograma: DadosCronograma = {})
  export interface DadosCronograma { codigoFase?: string | null; prontoQuando?: string | null; horasEstimadas?: number | null }
  ```
  Campos `readonly dependeDe: string[]` (códigos, sem repetição, sem o próprio: `DEPENDENCIA_PROPRIA`), `codigoFase: string | null`, `prontoQuando: string | null` (trim; vazio = null; > 300 = `PRONTO_QUANDO_LONGO`), `horasEstimadas: number | null` (> 0 e ≤ 9999,9, uma casa: `HORAS_INVALIDAS`). Métodos de cópia levam os três campos; `semDependencia()`/`comDependencia()` viram `comDependencias(codigos: string[])`. `toJSON` devolve `dependeDe: string[]`, `codigoFase`, `prontoQuando`, `horasEstimadas`; sem `prioridade`.
- Repositório: `carregar` lê `tarefa_dependencias` numa consulta (sem ondas) e **omite** predecessoras que estão na lixeira; `criar`/`editar` regravam os vínculos apagando só os que **não** apontam para tarefa na lixeira (o vínculo com tarefa na lixeira fica). Ordenação `ORDER BY posicao, data_fim` (sem prioridade).
- Casos de uso: entrada `codigosDependencias?: string[]` (Criar e Editar), `codigoFase?: string | null`, `prontoQuando?`, `horasEstimadas?`. Conferências **só quando o valor muda** em relação à tarefa atual: predecessora existe (404), mesmo projeto (`DEPENDENCIA_OUTRO_PROJETO`), sem ciclo em grafo com várias arestas (`DEPENDENCIA_CIRCULAR`, mensagem com o título da tarefa que fecha o ciclo); fase existe no projeto (`FASE_INVALIDA` 400, também quando sumiu); fase em projeto geral = 400 `PROJETO_GERAL_FIXO`.
- Rota: aceita `dependeDe: string[]`; se não vier e vier `codigoDependencia` (string ou null), usa `[codigoDependencia]`/`[]`; `prioridade` no corpo é ignorada.
- Histórico (`eventosDaMudanca`): `fase {antes, depois}`, `pronto_quando {antes, depois}`, `horas {antes, depois}`, `dependencias {incluidas, retiradas}` quando mudam.

- [ ] **Step 1: Testes que falham**
  - Criar com `codigosDependencias: [a, b]` → `dependeDe` = `[a, b]`; com tarefa de outro projeto → 400 `DEPENDENCIA_OUTRO_PROJETO`; editar `a` para depender da que depende dela → 400 `DEPENDENCIA_CIRCULAR`; reenviar a mesma lista não reconfere (montar dado antigo com predecessora de outro projeto direto no repositório em memória e editar só o título: 200).
  - `horasEstimadas: 0` → 400 `HORAS_INVALIDAS`; `12.5` grava; `prontoQuando` com 301 caracteres → 400.
  - `codigoFase` de outro projeto → 400 `FASE_INVALIDA`; em geral → 400 `PROJETO_GERAL_FIXO`.
  - HTTP: corpo com `prioridade: "P1"` e `codigoDependencia: x` → 200, resposta sem `prioridade`, `dependeDe: [x]`.
  - Lixeira: B depende de A e C; A vai para a lixeira; B carregada mostra `[C]`; editar o título de B; restaurar A; B mostra `[A, C]` (memória e integração).
  - Histórico: mudar fase, horas, pronto quando e dependências gera os quatro eventos; nada muda = nenhum.
- [ ] **Step 2:** Rodar; falham.
- [ ] **Step 3:** Implementar (Task 1 já feita pelo mesmo implementador).
- [ ] **Step 4:** `npm run build && npm test` e integração inteira; passam. `npm run clean` antes do build se sobrar `.js` velho.
- [ ] **Step 5:** Commits separados: `refactor(tarefas): várias dependências e sem prioridade` e `feat(tarefas): fase, pronto quando e horas estimadas`.

### Task 4: Fases do projeto (back)

**Files:**
- Create: `source/domain/entity/FaseProjeto.ts`, `source/domain/interfaces/FaseProjetoRepositoryInterface.ts`, `source/infra/repository/memory/FaseProjetoRepositoryMemory.ts`, `source/infra/repository/database/FaseProjetoRepositoryDatabase.ts`, `source/useCases/projetos/GerirFasesProjeto.ts`
- Modify: factories, `ProjetoRoutes.ts`, `excluirDadosDoProjeto.ts` (se precisar; a FK do projeto já é CASCADE), `mensagensDeErro.ts`, `swagger.ts`
- Test: `test/gerirFasesProjeto.test.ts`, `test/http/fases.test.ts`, `test/integracao/fases.int.ts`

**Interfaces:**
- Consumes: `Tarefa.codigoFase` (Task 3); validador de cor de `ColunaProjeto`.
- Produces: `FaseProjeto { codigo; nome; entrega: string | null; cor: string; ordem: number }` (nome 1 a 80, entrega até 300); `FaseProjetoRepositoryInterface { listarDoProjeto(codigoProjeto): Promise<FaseProjeto[]>; substituir(codigoProjeto, fases: FaseProjeto[]): Promise<void> }` (`substituir` numa transação: trava o projeto `FOR NO KEY UPDATE`, põe `fase_codigo = NULL` nas tarefas das fases excluídas, apaga, insere/atualiza na ordem da lista); `GET /projetos/:codigo/fases` (acesso completo ao projeto; cartão = 403 `PROJETO_SEM_ACESSO`); `PUT /projetos/:codigo/fases` corpo `{ fases: [{ codigo?, nome, entrega?, cor }] }` (mesma regra do `PUT /colunas`: `gestao` ou `lider` por `papelNoProjeto`), resposta = lista gravada.
- Erros: código que não é fase atual = 409 `CRONOGRAMA_MUDOU`; nome repetido sem diferenciar maiúsculas = 400 `FASE_NOME_REPETIDO`; lista inválida = 400 `FASES_INVALIDAS`; projeto geral = 400 `PROJETO_GERAL_FIXO`.

- [ ] **Step 1: Testes que falham**: criar duas fases e reordenar (ordem segue a lista); excluir fase com tarefa → tarefa fica com `codigoFase` null; código desconhecido → 409; nome "Agenda" e "agenda" → 400; geral → 400; membro da equipe que não é líder `PUT` → 403; membro da equipe `GET` → 200; fora da equipe (cartão) `GET` → 403.
- [ ] **Step 2:** Rodar; falham.
- [ ] **Step 3:** Implementar no padrão de `GerirColunasProjeto`.
- [ ] **Step 4:** `npm test` + `test/integracao/fases.int.ts`; passam.
- [ ] **Step 5:** Commit `feat(projetos): fases do cronograma`.

### Task 5: Documentação do back

**Files:**
- Modify: `docs/GUIA_DE_USO.md` (seção Cronograma e Pausas e feriados), `docs/sistema/06_documento_do_sistema.md` seção 3 (quem edita fases e pausas), `docs/PUBLICACAO.md` ("Publicação da sessão 33a": backup do banco e anexos, back e front juntos, `Migração aplicada: 035_cronograma.sql`, `curl` `GET /api/pausas` = 401 e `GET /api/projetos/x/fases` = 401; voltar = restaurar o `pg_dump`).
- [ ] **Step 1:** Escrever. **Step 2:** `npm run lint && npm run format:check`. **Step 3:** Commit `docs(projetos): guia e publicação da sessão 33a`.

### Task 6: Cálculo do cronograma (front, puro)

**Files:**
- Create: `src/lib/diasUteis.js`, `src/lib/cronograma.js`
- Test: `test/diasUteis.test.js`, `test/cronograma.test.js`

**Interfaces:**
- Produces:
  - `ehDiaUtil(data, pausas): boolean` (seg a sex fora de qualquer `[inicio, fim]`; compara pelo dia local `AAAA-MM-DD`).
  - `diasUteis(inicio, fim, pausas): number` (inclusivo; `fim < inicio` = 0).
  - `folgaEmDiasUteis(conclusao, prazo, pausas): number` (dias úteis em `(conclusao, prazo]`; se `conclusao > prazo`, o negativo de `(prazo, conclusao]`).
  - `montarCronograma({ projeto, fases, tarefas, pausas, gente, hoje })` → `{ inicio, prazoFinal, conclusaoPrevista, folga, esforco: { horas, comHoras, total }, equipe, grupos: [{ fase | null, inicio, fim, diasUteis, progresso, tarefas: [{ ...t, n, diasUteis, pessoas, perfil, dependeDeN: number[], atrasada }] }], semanas: [{ segunda, rotuloMes, pausa, feriado }], datasImportantes: [{ data, texto, tipo: 'inicio'|'feriado'|'pausa'|'prazo'|'conclusao' }] }`.
- Regras (spec 5.2): ordem fases pela `ordem`, tarefas por início, prazo, criação; "Sem fase" por último e só se tiver tarefa; `n` de 1 a N nessa ordem; `perfil` = `"Sênior (2) + Júnior (1)"` pelos nomes das senioridades de `gente` (sem senioridade = "Sem senioridade"; sem responsável = "—"); `semanas` da segunda da semana do menor entre `projeto.inicio` e a primeira tarefa até a semana do maior entre prazo final e conclusão prevista; `pausa` = os 5 dias úteis da semana cobertos por pausa; `feriado` = algum dia da semana coberto por feriado; datasImportantes só no intervalo do projeto, ordenadas.

- [ ] **Step 1: Testes que falham** (valores do exemplo da planilha): `diasUteis('2026-10-15','2026-11-05', [])` = 16; com feriado 02/11 = 15; `folgaEmDiasUteis('2027-04-13','2027-04-15')` = 2 e invertido = -2; tarefa com `inicio` `'2026-11-30T15:00:00Z'` conta 30/11; semana 23/11 com pausa 23 a 27/11 → `pausa: true`; fases A e B com tarefas fora de ordem de data numeram por início; "Sem fase" no fim; dependência para tarefa fora da lista é omitida de `dependeDeN`; projeto sem tarefas → `conclusaoPrevista` e `folga` null, `grupos` só com fases vazias (`inicio` null); perfil e esforço.
- [ ] **Step 2:** `npm test`; falham. **Step 3:** Implementar. **Step 4:** Passam. **Step 5:** Commit `feat(projetos): cálculo do cronograma`.

### Task 7: Serviços, mapeamento e saída da prioridade (front)

**Files:**
- Modify: `src/services/tarefas.js`, `src/lib/apiMappers.js`, `src/services/projetos.js` (`listarFases(codigo)`, `gravarFases(codigo, fases)`), Create `src/services/pausas.js` (`listar()`, `gravar(pausas)`), `test/apiRouteCoverage.test.js`, `test/apiMappers.test.js`, `test/tarefas.test.js`, `src/lib/rascunhoTarefa.js`, `src/components/{TaskModal,CartaoTarefa,KanbanTarefas}.jsx`, `src/pages/{Tarefas,Estrategia}.jsx`, `src/lib/utils.js`
- **Interfaces:** tarefa da tela ganha `dependeDe: string[]`, `faseId`, `prontoQuando`, `horas`; corpo da API manda `dependeDe`, `codigoFase`, `prontoQuando`, `horasEstimadas` (só se mudou, como `corpoTarefa(t, antes)` já faz); sem `prioridade` em lugar nenhum; `KanbanTarefas` ordena por prazo.
- `TaskModal`: Fase (select das fases do projeto, "Sem fase"), Pronto quando (até 300), Horas estimadas (número, passo 0,5), Depende de com várias (componente `Multi.jsx`), sem Prioridade; ao gravar com 400 `FASE_INVALIDA`, mostra o erro e chama o recarregar do projeto (Review Focus 5).
- [ ] **Step 1:** Testes que falham (mappers, `corpoTarefa`, rotas novas no `apiRouteCoverage`). **Step 2:** Falham. **Step 3:** Implementar. **Step 4:** `npm test && npm run lint`. **Step 5:** Commits `refactor(tarefas): sem prioridade e com várias dependências` e `feat(tarefas): fase, pronto quando e horas na ficha`.

### Task 8: Tela do cronograma e Pausas em Configurações (front)

**Files:**
- Create: `src/components/Cronograma.jsx` (grade + resumo + linha rápida), `src/components/FasesModal.jsx`, `src/components/PausasKonvex.jsx`
- Modify: `src/pages/Projeto.jsx` (troca `gantt()` por `<Cronograma>`; botão some no geral; `?visao=cronograma` abre direto), `src/pages/Projetos.jsx` (depois de criar, navega para `/projetos/<id>?visao=cronograma`), `src/pages/Configuracoes.jsx` + `src/lib/permissoes.js` (aba `pausas`, "Pausas e feriados", permissão `config.estrutura`), `src/styles/components.css`, `src/styles/responsive.css`
- **Interfaces:** `<Cronograma projeto fases tarefas pausas gente papel acoes aoSalvar abrir />` consome `montarCronograma` (Task 6); carrega fases e pausas com `useCarregar(..., { chave })` incluindo a pessoa e o projeto; linha rápida chama `tarefas.criar` com `{ titulo, inicio, fim, codigoFase }` e mantém o foco no título; ⋯ da fase (`ActionMenu`) com Editar e Excluir (confirmação com `alerts.confirm`: "As N tarefas desta fase vão para Sem fase"); 409 `CRONOGRAMA_MUDOU` recarrega e avisa.
- Grade conforme spec 5.4: colunas fixas à esquerda (nº, Tarefa, Pronto quando, Início, Prazo limite, Status, Dias úteis, Horas, Pessoas, Perfil, Depende de, Responsáveis); calendário por semana com meses; cinza nas semanas de pausa, marca de feriado no topo; barra clara no trecho de pausa; datas na barra; linha de hoje. No celular: Tarefa fixa ao rolar e colunas Pronto quando, Perfil, Depende de, Responsáveis escondidas.
- [ ] **Step 1:** Implementar. **Step 2:** `npm test && npm run lint && npm run format:check`. **Step 3:** Abrir no Vite (`--port 4173 --strictPort`, `VITE_API_URL=http://localhost:5002`) e conferir claro/escuro, 375 px. **Step 4:** Commit `feat(projetos): tela do cronograma e pausas da Konvex`.

### Task 9: PDF do cronograma (front)

**Files:**
- Create: `src/components/CronogramaImpressao.jsx`
- Modify: `src/components/Cronograma.jsx` (botão "PDF" com escolha "Visão geral" / "Detalhado"), `src/styles/components.css` (bloco `@media print` dentro de `.impressao-raiz`, `@page { size: A4 landscape }`)
- **Interfaces:** `<CronogramaImpressao versao="geral"|"detalhado" dados={montarCronograma(...)} projeto clientes />` por `createPortal` em `.impressao-raiz` + classe `com-doc-impressao` no body enquanto existe (mesmo mecanismo de `Precificacao.jsx`); chama `window.print()` depois de montar e remove no `afterprint`.
- Conteúdo (spec 5.5): Visão geral = cabeçalho (projeto, nomes dos clientes sem contato, período, pessoas), cartões, linha do tempo por fase, pausas, marcos, datas importantes, "Como ler"; Detalhado = grade inteira sem nomes de pessoas e com o grupo "Sem fase"; rodapé "Gerado em dd/mm/aaaa".
- [ ] **Step 1:** Implementar. **Step 2:** Conferir com `page.pdf({ printBackground: true, landscape: true })` do Playwright (cores aparecem, semanas cabem na largura, Detalhado quebra página sem cortar linha). **Step 3:** Commit `feat(projetos): PDF do cronograma`.

### Task 11: Datas sempre em dd/mm/aaaa e editar a entrada na equipe (pedido do usuário, 30/11)

O Chrome desenha `<input type="date">`/`"time"` no idioma do navegador (mm/dd/aaaa em inglês), ignorando `lang="pt-BR"`. Varredura de 30/11 (front): `type="date"` em `TaskModal.jsx:660,707,713`, `Cronograma.jsx:162,170`, `SeletorPeriodo.jsx:45,52`; `t: 'date'` (via `FormModal`) em `Agenda.jsx:31`, `Projetos.jsx:53-54`, `Pessoas.jsx:97,102,176`, `Capacitacoes.jsx:40`, `PausasKonvex.jsx:39-40`, `Perfil.jsx:263`, `AreasPessoa.jsx:50-51,77,112`, `EquipeProjeto.jsx:56,78`; `t: 'time'` em `Agenda.jsx:32`, `Capacitacoes.jsx:41`. Textos já saem em dd/mm/aaaa.

**Files:**
- Create: `src/components/CampoData.jsx` (texto com máscara `dd/mm/aaaa`, botão de calendário próprio em português, semana começando no domingo, meses em português; aceita `min`/`max`; valor de entrada e saída em `AAAA-MM-DD`, igual ao input nativo, para não mudar quem usa), `src/lib/dataBr.js` (`isoParaBr`, `brParaIso` → `null` se inválida, `mascararData`), `test/dataBr.test.js`
- Modify: `FormModal.jsx` (`t: 'date'` usa `CampoData`; `t: 'time'` vira campo `HH:MM` 24 h com máscara), e todos os `type="date"` acima.
- Back: `PATCH /projetos/:codigo/membros/:codigoUsuario` com `{ dataEntrada, dataSaida? }` (mesma permissão de adicionar membro; `Participacao` já valida saída ≥ entrada; entrada no futuro = 400; datas pela `lerData`), caso de uso em `useCases/projetos/Equipe.ts`, testes de unidade e HTTP; swagger.
- Front: "Editar datas" no ⋯ da pessoa em `EquipeProjeto.jsx` (atual e antiga), serviço `projetos.editarMembro`, `apiRouteCoverage`.

- [ ] Step 1: testes de `dataBr` (31/02/2026 inválida; 29/02/2028 válida; máscara) e do PATCH (403 sem permissão, 400 saída antes da entrada, 200 grava). Step 2: falham. Step 3: implementar. Step 4: `npm test`, lint, format nos dois repos; conferir no navegador (Chrome em inglês: `--lang=en-US` no Playwright) que todo campo mostra dd/mm/aaaa, claro/escuro, 375 px. Step 5: commits `feat(ui): campo de data em dd/mm/aaaa` e `feat(projetos): editar datas de quem está na equipe`.

### Task 10: e2e e levantamento

**Files:**
- Create: `e2e/cronograma-33a.mjs`
- Modify: e2e que usam prioridade ou "Depende de" único (procurar `Prioridade`, `dependeDe`)
- [ ] **Step 1:** Escrever: gerente (Gabi) cria projeto pela tela e cai no Cronograma; cria fases "Preparação" e "Entrega"; lança 3 tarefas pela linha rápida; abre uma e liga duas dependências e horas; conclui uma (vai para Em análise e aprova); gera Visão geral e Detalhado (texto esperado no portal, sem "·", sem telefone); diretora cadastra uma pausa em Configurações e a semana fica cinza; membro fora da equipe não abre; troca de conta na mesma aba (Gabi → membro) sem dados de Gabi; 375 px escuro.
- [ ] **Step 2:** Reconstruir a API de dev (`docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`), `API_URL=http://localhost:5002 npm run dados:ficticios`, rodar o e2e e o levantamento de 52 telas. **Step 3:** Commit `test(projetos): e2e do cronograma`.

---

## Fim da sessão

Revisão final da branch (pedir ao revisor: troca de conta na mesma aba; datas com horário vindas da tela; "dá para fazer pela tela?"; front antigo em cache), PRs nos dois repos, atualizar `CLAUDE.md` ("Onde estamos"), `.konvex/acompanhamento.md` e `.konvex/roteiro.md`.
