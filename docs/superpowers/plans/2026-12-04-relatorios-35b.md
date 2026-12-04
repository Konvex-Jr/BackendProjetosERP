# Sessão 35b: relatórios montáveis — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba **Montar** em Relatórios (agrupar por pessoa, área ou projeto; colunas; filtros; CSV), relatórios salvos e fixados por pessoa, filtro por classe em Projetos e as quatro miudezas da 35a.

**Architecture:** Cálculo puro em `source/domain/service/relatorioMontado.ts` (reaproveita as funções de `relatorios.ts` da 35a), carregado por `ConsultarRelatorios.montar` e exposto em `GET /relatorios/montar`. Relatórios salvos numa tabela nova (migração 040) com caso de uso `GerirRelatoriosSalvos` e CRUD em `/relatorios/salvos`. No front, `src/lib/relatorioMontado.js` (puro) + `components/relatorios/Montar.jsx` com `lazy()`.

**Tech Stack:** Express + TypeScript + `pg` + Jest (back); React 18 JS + Vite + `node:test` (front); Playwright nos e2e.

**Spec:** `docs/superpowers/specs/2026-12-04-relatorios-35b-design.md` (leia antes; este plano não repete as regras de cada coluna, seção 5.2).

## Global Constraints

- Back (`~/BackendProjetosERP`) e front (`~/FrontendProjetosERP`) na branch `feat/sessao-35b`. Commits em português, Conventional Commits, escopo `projetos` (back) / `ui` (front), terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca rodapé "Sonnet".
- Antes de cada commit: `npm run lint && npm run format:check` (no back: `npx eslint . --ignore-pattern '.konvex/**'` + `npm run format:check`), sem pipe.
- Testes do back: `npm test`; integração: `DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5434/konvex_teste npx jest --runInBand --testMatch '**/test/integracao/<arq>'`, também com `TZ=America/Sao_Paulo`. Testes do front: `npm test` (arquivos em `test/*.test.js`).
- Erros: `ErroValidacao` 400, `ErroProibido` 403, `ErroConflito` 409, mensagens em `source/shared/erros/mensagensDeErro.ts` (bloco `RELATORIOS`) dizendo o valor errado. Nunca 500 por entrada inválida.
- Repositório novo = interface + memória + banco + método nas duas factories.
- Sem permissão nova: quem monta e salva = `relatorios.verTodos` ou `relatorios.verDaArea` (`alcadaDe`; `null` = 403 `RELATORIOS_SEM_PERMISSAO`).
- Relatório só tem números e nomes de pessoa, área e projeto. Nunca títulos de tarefa, item da Biblioteca ou comentário.
- Nunca "·" nos textos das telas. Telas responsivas (só em `src/styles/responsive.css`), visual Halo, claro e escuro.
- Orçamento do pacote de entrada 85 KB (hoje 84,5): tudo novo de Relatórios atrás de `lazy()`; conferir com `npm run build && npm run orcamento`.
- Chaves exatas (back e front iguais):
  - `agrupar`: `pessoa | area | projeto`.
  - Colunas de tarefa: `concluidas, comAtraso, noPrazo, atrasadasHoje, emAnaliseHoje, abertasHoje, horasEstimadas`.
  - Colunas só por pessoa: `aprovou, projetos, liderou, deuCapacitacao, assistiu, reunioes, biblioteca, comentarios`.
  - Período salvo: `{ tipo: "semana"|"mes"|"semestre"|"semestrePassado"|"ano"|"anoPassado" }` ou `{ tipo: "datas", de, ate }` (as mesmas chaves de `PERIODOS_RELATORIO` em `src/lib/periodo.js`).
- Limites: nome 1 a 80 caracteres (aparado), até 30 salvos por pessoa, até 6 fixados.

## Review Focus

1. Troca de conta na mesma aba: os salvos e os fixados da pessoa A nunca aparecem para a pessoa B (memória de tela guardada com `me`; chave do `useCarregar` com a pessoa). Teste no e2e (Task 10) e em `test/relatorioMontado.test.js` (chave inclui a pessoa).
2. Gerente com filtro salvo de área/projeto que saiu da alçada (troca de cargo): a consulta ignora o filtro (`filtrosIgnorados`) e **nunca** devolve números de fora da alçada. Teste HTTP na Task 3.
3. Datas com horário vindas da tela (`...T15:00:00Z`) e `TZ=America/Sao_Paulo`: comentário e reunião às 23h30 do último dia contam no período. Teste de integração na Task 2 e unitário na Task 1 (`diaNoFuso`).
4. Mesma tarefa com dois responsáveis e projeto em subárea: no agrupamento por área conta uma vez, só na área direta; por pessoa conta para os dois. Teste na Task 1.
5. Relatório salvo com período relativo aberto em outra semana mostra a semana atual, não a do dia em que foi salvo. Teste em `test/relatorioMontado.test.js` (Task 8).

---

## Backend

### Task 1: cálculo do relatório montado (função pura) + áreas inativas no Resumo

**Files:**
- Create: `source/domain/service/relatorioMontado.ts`
- Modify: `source/domain/service/relatorios.ts` (exportar os auxiliares; `calcularResumo` com inativas; `ProjetoRel` ganha `classe`, `dataInicio`, `dataFim`; `EventoRel` ganha `codigoAutor`)
- Test: `test/relatorioMontado.test.ts`, `test/relatorios.test.ts` (inativas)

**Interfaces:**
- Consumes: de `relatorios.ts`: `DadosRelatorio`, `Alcada`, `Intervalo`, `alcadaDe`, `projetosDaAlcada`, `contarPessoa`, `pessoasDoRelatorio`, `concluidaEm`, `noPrazo`, `atrasadaHoje`, `porcentagem`, `dia`, `dentro`, `cruza`, `diaNoFuso` (passam a ser `export`).
- Produces:
  ```ts
  export type Agrupar = "pessoa" | "area" | "projeto";
  export const COLUNAS_TAREFA: readonly string[]; export const COLUNAS_PESSOA: readonly string[];
  export interface FiltrosMontagem { area?: string; projeto?: string; classe?: string; pessoa?: string }
  export interface Montagem { agrupar: Agrupar; colunas: string[]; filtros: FiltrosMontagem }
  export interface ExtrasMontagem {           // só preenchido para as colunas pedidas
      aprovacoes: { codigoAutor: string | null; codigoProjeto: string | null; em: Date }[];
      comentarios: { codigoAutor: string; codigoTarefa: string; em: Date }[];
      reunioes: { data: Date; criadoPor: string; participantes: string[] }[];
      biblioteca: { codigoAutor: string | null; criadoEm: Date }[];
      tarefasPorCodigo: Map<string, string>;    // codigoTarefa -> codigoProjeto (só fora da lixeira)
  }
  export interface LinhaMontada { codigo: string | null; nome: string; foto?: string | null; naEj?: boolean; [coluna: string]: unknown }
  export function conferirMontagem(m: Montagem): void; // lança ErroValidacao (AGRUPAR_INVALIDO, COLUNA_INVALIDA, COLUNA_SO_POR_PESSOA, SEM_COLUNAS)
  export function calcularMontado(d: DadosRelatorio, extras: ExtrasMontagem, alcada: Alcada, i: Intervalo, m: Montagem): LinhaMontada[];
  ```
  `TarefaRel` ganha `codigo: string`.

- [ ] **Step 1: testes que falham** em `test/relatorioMontado.test.ts`, com dados montados à mão (área Projetos com subárea Execução; projetos P1 em Projetos e P2 em Execução, classes `a`/`b`; tarefas de Ana e Bia, uma com os dois responsáveis; hoje = 2026-12-04, período 2026-11-30..2026-12-06):
  - `agrupar pessoa conta concluidas, comAtraso e noPrazo por responsável` — tarefa com dois responsáveis conta 1 para cada.
  - `agrupar area conta só os projetos ligados direto à área` — linha Projetos não inclui P2; Execução inclui P2; soma das linhas = total de tarefas.
  - `area inativa só aparece com algum número` e `Sem área só com verTodos e algum número`.
  - `agrupar projeto mostra projeto com número ou datas que cruzam o período` — projeto encerrado em 2026-10 sem número fica fora.
  - `fotos de hoje independem do período` — `atrasadasHoje`, `emAnaliseHoje`, `abertasHoje` iguais com dois períodos diferentes.
  - `horasEstimadas sem nenhuma com horas = null`; `noPrazo sem concluídas = null`.
  - `aprovou conta eventos do autor no período e na alçada` — evento com `codigoProjeto: null` conta só com `alcada.todas`.
  - `comentarios conta só de tarefas fora da lixeira e de projetos da alçada` (tarefa fora de `tarefasPorCodigo` não conta).
  - `reunioes conta participante e quem criou, uma vez` e `biblioteca conta itens criados no período`.
  - `filtro classe recorta tarefas, aprovou, comentarios, projetos e liderou, não capacitações, reuniões e biblioteca`.
  - `filtro area inclui subáreas`; `filtro pessoa deixa só a linha dela`.
  - `gerente da área não vê projeto de outra área` (`alcada.todas = false`).
  - `dia de São Paulo`: comentário em `2026-12-07T02:30:00Z` (23h30 de 06/12 em SP) conta no período.
  - `conferirMontagem` lança `COLUNA_SO_POR_PESSOA` para `{ agrupar: "area", colunas: ["reunioes"] }`, `COLUNA_INVALIDA` para `"xyz"`, `AGRUPAR_INVALIDO` para `"time"`, `SEM_COLUNAS` para `[]`.
  - Em `test/relatorios.test.ts`: `resumo inclui área inativa com algum número` (e a omite sem número).
- [ ] **Step 2:** `npx jest test/relatorioMontado.test.ts test/relatorios.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar `relatorioMontado.ts` e ajustar `relatorios.ts`. Filtros aplicados antes: projetos = `projetosDaAlcada` ∩ área (com subáreas, mesmo BFS de `alcadaDe`) ∩ projeto ∩ classe. Linhas por pessoa: regra de `pessoasDoRelatorio` (seção 5.3 da spec), e com filtro de área/projeto só quem tem número nas colunas escolhidas ou esteve na equipe/área filtrada. Só calcular as colunas de `m.colunas`. Mensagens novas em `MENSAGENS_DE_ERRO.RELATORIOS`. `calcularContribuicao` continua com o mesmo resultado (testes da 35a passam sem mudança).
- [ ] **Step 4:** `npm test` → PASS (inclui os testes da 35a).
- [ ] **Step 5:** commit `feat(projetos): cálculo do relatório montado`.

### Task 2: dados extras nos repositórios

**Files:**
- Modify: `source/domain/interfaces/TarefaEventoRepositoryInterface.ts`, `ComentarioTarefaRepositoryInterface.ts`, `ReuniaoRepositoryInterface.ts` e as versões em `source/infra/repository/memory/` e `database/`
- Test: `test/integracao/relatorioMontado.int.ts` (novo), testes de memória onde já houver arquivo do repositório

**Interfaces:**
- Produces:
  ```ts
  // TarefaEvento: listarNoIntervalo passa a devolver também o autor; projeto pode ser nulo (projeto excluído)
  listarNoIntervalo(de: Date, ate: Date, tipos: string[]): Promise<{ tipo: string; codigoProjeto: string | null; codigoAutor: string | null; em: Date }[]>;
  // ComentarioTarefa
  listarNoIntervalo(de: Date, ate: Date): Promise<{ codigoAutor: string; codigoTarefa: string; em: Date }[]>;
  // Reuniao (todas, sem filtro de pessoa)
  listarNoIntervalo(de: Date, ate: Date): Promise<Reuniao[]>;
  ```
  Biblioteca: usar `listar()` existente (autor e `criadoEm` já vêm).

- [ ] **Step 1:** testes de integração: com o banco migrado até o fim, grava eventos (um com `projeto_codigo` nulo), comentários e reuniões, e confere os três métodos, incluindo um comentário às `2026-12-07T02:30:00Z` dentro de `[2026-12-06T03:00Z, 2026-12-08T03:00Z]`. O `calcularResumo` segue lendo `codigoProjeto` (tratar nulo como fora da alçada, exceto em `aprovou`).
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar nas três camadas (memória e banco).
- [ ] **Step 4:** `npm test` e o int acima (UTC e `TZ=America/Sao_Paulo`) → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `feat(projetos): contagens de comentários, reuniões e aprovações no intervalo`.

### Task 3: rota `GET /relatorios/montar`

**Files:**
- Modify: `source/useCases/relatorios/ConsultarRelatorios.ts`, `source/infra/http/routes/RelatoriosRoutes.ts`, `source/shared/erros/mensagensDeErro.ts`
- Test: `test/http/relatorios.http.test.ts` (novos casos)

**Interfaces:**
- Consumes: `conferirMontagem`, `calcularMontado`, `ExtrasMontagem` (Task 1); repositórios (Task 2).
- Produces:
  ```ts
  export function lerMontagem(query: any): Montagem; // agrupar, colunas "a,b,c", area, projeto, classe, pessoa
  async montar(usuario: UsuarioAutenticado, intervalo: Intervalo, m: Montagem):
      Promise<{ de: string; ate: string; agrupar: Agrupar; colunas: string[];
                filtrosIgnorados: { filtro: "area"|"projeto"|"classe"|"pessoa"; motivo: "inexistente"|"foraDaAlcada" }[];
                linhas: LinhaMontada[] }>;
  ```
  `carregar` passa a pôr `classe`, `dataInicio`, `dataFim` nos projetos e `codigo` nas tarefas; os extras só são lidos quando alguma coluna os pede (eventos com folga de um dia em cada ponta, como o Resumo).

- [ ] **Step 1:** testes HTTP: 401 sem login; 403 sem permissão; 400 `PERIODO_INVALIDO`, `AGRUPAR_INVALIDO`, `COLUNA_INVALIDA` (mensagem cita o valor), `COLUNA_SO_POR_PESSOA`; diretor por pessoa com `concluidas,reunioes`; gerente da área com `projeto` de outra área → `filtrosIgnorados: [{ filtro: "projeto", motivo: "foraDaAlcada" }]` e nenhuma linha/número da outra área; projeto inexistente → `motivo: "inexistente"`; pessoa fora da alçada do gerente → ignorada.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar. Conferir filtros contra as áreas da alçada (com subáreas), os projetos carregados, as classes (`criarClasseProjetoRepository().listar()`) e as pessoas que aparecem na alçada; inválido sai de `m.filtros` e entra em `filtrosIgnorados`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** commit `feat(projetos): rota do relatório montado`.

### Task 4: relatórios salvos (migração 040)

**Files:**
- Create: `migrations/040_relatorios_salvos.sql`, `source/domain/entity/RelatorioSalvo.ts`, `source/domain/interfaces/RelatorioSalvoRepositoryInterface.ts`, `source/infra/repository/memory/RelatorioSalvoRepositoryMemory.ts`, `source/infra/repository/database/RelatorioSalvoRepositoryDatabase.ts`, `source/useCases/relatorios/GerirRelatoriosSalvos.ts`
- Modify: `RepositoryFactoryInterface.ts`, `MemoryRepositoryFactory.ts`, `DatabaseRepositoryFactory.ts`, `RelatoriosRoutes.ts`, `mensagensDeErro.ts`
- Test: `test/relatoriosSalvos.http.test.ts`, `test/integracao/migracao040.int.ts`

**Interfaces:**
- Consumes: `conferirMontagem` (Task 1) para validar `config`.
- Produces:
  ```sql
  relatorios_salvos (codigo uuid PK DEFAULT gen_random_uuid(), dono_codigo uuid NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    nome varchar(80) NOT NULL CHECK (btrim(nome) <> ''), config jsonb NOT NULL, fixado boolean NOT NULL DEFAULT false,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(), UNIQUE (dono_codigo, nome))
  ```
  ```ts
  export interface ConfigRelatorio { agrupar: Agrupar; colunas: string[]; periodo: { tipo: string; de?: string; ate?: string };
      filtros: FiltrosMontagem; ordem?: { coluna: string; sentido: "asc" | "desc" } }
  export function lerConfigRelatorio(valor: unknown): ConfigRelatorio; // 400 CONFIG_INVALIDA / PERIODO_INVALIDO / erros de conferirMontagem
  interface RelatorioSalvoRepositoryInterface {
      listarDoDono(codigoDono: string): Promise<RelatorioSalvo[]>;   // por nome, pt-BR
      buscar(codigo: string): Promise<RelatorioSalvo | null>;
      criar(r: RelatorioSalvo): Promise<RelatorioSalvo>; editar(r: RelatorioSalvo): Promise<RelatorioSalvo>; excluir(codigo: string): Promise<void>;
  }
  ```
  Rotas: `GET /relatorios/salvos`, `POST /relatorios/salvos` `{ nome, config, fixado? }` (201), `PUT /relatorios/salvos/:codigo` `{ nome?, config?, fixado? }`, `DELETE /relatorios/salvos/:codigo` (204). Resposta: `{ codigo, nome, config, fixado, atualizadoEm }`.

- [ ] **Step 1:** testes: sem permissão de relatórios = 403; lista só os do dono; relatório de outra pessoa no PUT/DELETE = 404; nome vazio = 400; nome repetido (mesmo dono, ignorando espaços nas pontas) = 409 `RELATORIO_NOME_REPETIDO`; nome igual de donos diferentes = ok; 31º = 400 `LIMITE_DE_RELATORIOS`; 7º fixado = 400 `LIMITE_DE_FIXADOS`; `config` com coluna desconhecida = 400; `periodo.tipo: "datas"` sem `de` = 400 `PERIODO_INVALIDO`; integração: migração 040 cria a tabela e `ON DELETE CASCADE`; 23505 do banco vira 409.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar. Nome repetido conferido no caso de uso e também pelo 23505 (`responderErro`). Limites conferidos no caso de uso.
- [ ] **Step 4:** `npm test` + `migracao040.int.ts` (UTC e SP) + `npm run test:integracao` completo → PASS.
- [ ] **Step 5:** commit `feat(projetos): relatórios salvos e fixados`.

### Task 5: docs do back

**Files:** `docs/GUIA_DE_USO.md` (aba Montar), `docs/sistema/06_documento_do_sistema.md` (seção 3: quem monta e salva), `docs/PUBLICACAO.md` ("Publicação da sessão 35b": backup, back e front juntos, `Migração aplicada: 040_relatorios_salvos.sql`, `curl` de `GET /api/relatorios/montar` e `/api/relatorios/salvos` = 401).

- [ ] **Step 1:** escrever. **Step 2:** lint/format. **Step 3:** commit `docs(projetos): relatórios montáveis no guia, no documento e na publicação`.

## Frontend

### Task 6: tabela (ordenação e linhas visíveis), CSV da Contribuição, cabeçalho da Alocação

**Files:**
- Modify: `src/components/Table.jsx`, `src/lib/tabela.js`, `src/components/relatorios/Contribuicao.jsx`, `src/components/relatorios/Alocacao.jsx`, `src/styles/responsive.css`
- Test: `test/tabela.test.js`

**Interfaces:**
- Produces: `export function primeiraDirecao(valoresDaColuna: unknown[]): 1 | -1` em `src/lib/tabela.js` (−1 = maior para menor quando todo valor não vazio é número); `Table` ganha a prop `aoMudarVisiveis(linhas)` chamada com as linhas depois da busca, filtros e ordem (todas as páginas).

- [ ] **Step 1:** testes: `primeiraDirecao([3, null, 1]) === -1`; `primeiraDirecao(['a', 'b']) === 1`; `primeiraDirecao([]) === 1`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** `Table.sort`: ao trocar de coluna, `dir = primeiraDirecao(rows.map(r => val(r, c)))`; mesma coluna inverte. `aoMudarVisiveis` num `useEffect` sobre `R`. Contribuição guarda as visíveis e o CSV usa elas. Alocação: `position: sticky; left: 0` na primeira coluna (cabeçalho e células) no celular, com fundo do tema (claro e escuro).
- [ ] **Step 4:** `npm test && npm run lint && npm run format:check` → PASS.
- [ ] **Step 5:** commit `fix(ui): ordem do maior para o menor, CSV pela busca e coluna fixa na Alocação`.

### Task 7: filtro por classe em Projetos

**Files:** Modify `src/lib/projetosInternos.js` (`filtrarProjetos(lista, { tipo, areaId, classeId })`, `classesDosProjetos(lista)`), `src/pages/Projetos.jsx`. Test: `test/projetosInternos.test.js`.

- [ ] **Step 1:** testes: `filtrarProjetos` com `classeId` deixa só os da classe (cartão e projeto completo; `p.classe?.codigo`); `classesDosProjetos` devolve as classes presentes, sem repetir, por nome.
- [ ] **Step 2:** FAIL. **Step 3:** select "Classe" ao lado de Tipo e Área, com "Todas"; classe que sumiu da lista volta a "todas" (como a área, 33d); entra em `filtrando`. **Step 4:** PASS + lint. **Step 5:** commit `feat(ui): filtro por classe em Projetos`.

### Task 8: lib e serviço do relatório montado

**Files:** Create `src/lib/relatorioMontado.js`; Modify `src/services/relatorios.js`, `src/lib/relatorios.js` (CSV genérico). Test: `test/relatorioMontado.test.js`.

**Interfaces:**
- Produces:
  ```js
  export const COLUNAS_MONTADO // [{ k, l, soPessoa, porcento?, dica? }] na ordem da spec 5.2; "aprovou" com dica "Desde 29/11/2026"; rótulos das fotos de hoje terminam em "hoje"
  export function colunasVisiveis(agrupar, marcadas) // tira as soPessoa fora de "pessoa", mantendo a ordem
  export function consultaMontada({ agrupar, colunas, filtros }, intervalo) // query string com só os filtros preenchidos
  export function configParaSalvar({ agrupar, colunas, periodo, datas, filtros, ordem }) // período relativo pelo nome
  export function abrirConfig(config, hoje = hojeLocal()) // { agrupar, colunas, periodo, intervalo, filtros, ordem } com intervaloDoPeriodo
  export function avisosIgnorados(filtrosIgnorados) // ["O filtro de projeto não vale mais e foi ignorado."]
  export function chaveMontado(me, config) // inclui me
  export function csvTabela(colunas, linhas) // genérico; csvContribuicao passa a usar
  relatorios.montar(params), relatorios.salvos.{ listar, criar, editar, excluir }
  ```
- [ ] **Step 1:** testes: período relativo `semana` salvo e aberto com `hoje = '2026-12-16'` dá a semana de 14 a 20/12; `datas` mantém as datas; `colunasVisiveis('area', ['concluidas','reunioes'])` = `['concluidas']`; `consultaMontada` sem filtros vazios; `chaveMontado` difere entre duas pessoas com a mesma config; `csvTabela` com BOM, `;` e CRLF; `csvContribuicao` igual ao de antes.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat(ui): cálculos e serviço do relatório montado`.

### Task 9: aba Montar e atalhos fixados

**Files:** Create `src/components/relatorios/Montar.jsx`; Modify `src/pages/Estrategia.jsx` (aba `['montar', 'Montar']`, atalhos), `src/styles/components.css` / `responsive.css`.

**Interfaces:** Consumes Task 8. `?visao=montar&relatorio=<codigo>` abre um salvo.

- [ ] **Step 1:** implementar conforme spec 5.1: agrupar (`Seg`), `SeletorPeriodo` com `PERIODOS_RELATORIO`, selects de área/projeto/classe/pessoa só com os da alçada (áreas e projetos tirados de `projetos.listar()` e `configuracoes.areas()`/`classes()` como em Projetos; pessoas pelas linhas por pessoa), caixas das colunas, `Table` com `aoMudarVisiveis`, Baixar CSV, "Meus relatórios" (select), Novo, Salvar, Salvar como... (`alerts` com campo de nome), Fixar/Desafixar, Excluir (`alerts.confirm`), aviso dos `filtrosIgnorados`, aviso no rodapé quando há filtro de área/projeto/classe e coluna sem projeto (capacitações, reuniões, Biblioteca), mensagem sem colunas e Salvar desabilitado. Atalhos "Fixados" acima das abas em `Estrategia.jsx` (somem sem fixados; carregados com `useCarregar` e `{ chave: ['salvos', me] }`).
- [ ] **Step 2:** `npm test && npm run lint && npm run format:check && npm run build && npm run orcamento` → PASS e orçamento ≤ 85 KB.
- [ ] **Step 3:** conferir à mão no Playwright (desktop e 375 px escuro), depois commit `feat(ui): aba Montar e relatórios fixados`.

### Task 10: e2e

**Files:** Create `e2e/relatorios-35b.mjs` (mesmo esqueleto de `e2e/relatorios-35a.mjs`, `parabensJaVisto()`, Playwright de `e2e/playwright.mjs`).

- [ ] **Step 1:** passos: (1) diretora monta por pessoa "Esta semana" com Concluídas e Com atraso, ordena (maior primeiro); (2) salva "Atrasos da semana", fixa, volta à aba Contribuição e abre pelo atalho; (3) troca para área: colunas só por pessoa somem; (4) CSV baixa só as linhas da busca; (5) Sair e entrar como Inês (gerente) na mesma aba: não vê os salvos da diretora nem os atalhos; só áreas da alçada nos filtros; (6) Projetos com filtro Classe; (7) 375 px escuro sem rolagem horizontal da página.
- [ ] **Step 2:** subir a stack (`KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`), dados fictícios, Vite em 4173 (`--strictPort`), rodar o e2e e o levantamento de 52 telas → ok.
- [ ] **Step 3:** commit `test(ui): e2e dos relatórios montáveis`.

### Task 11: revisão final e PRs

- [ ] Revisor final da branch inteira (back e front), pedindo: troca de conta na mesma aba, datas com horário vindas da tela, "dá para fazer pela tela?", filtro salvo fora da alçada.
- [ ] Corrigir, rodar tudo de novo, `gh pr create` nos dois repositórios (`--body-file`), atualizar `CLAUDE.md`, `.konvex/acompanhamento.md` e `.konvex/roteiro.md`.
