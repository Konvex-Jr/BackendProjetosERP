# Sessão 33b: requisitos, feriados nacionais e cronograma só do líder (plano)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** requisitos (RF/RNF/RN/AC) por projeto ligados às tarefas e no PDF; feriados nacionais automáticos no cronograma; campos de cronograma só com líder e gestão.

**Architecture:** back ganha `requisitos_projeto` + `tarefa_requisitos` (migração 036), CRUD em `/projetos/:codigo/requisitos`, `requisitos` na tarefa (dentro de `DadosCronograma`) e a regra `cronograma` em `regrasTarefa`. Front ganha `src/lib/requisitos.js`, `src/lib/feriados.js`, a visão Requisitos no projeto, o campo na ficha e as colunas no cronograma e no PDF.

**Tech Stack:** Express + TypeScript + `pg` (back, Jest); React 18 + Vite (front, `node:test` em `test/*.test.js`); Playwright no scratchpad (e2e).

**Spec:** `docs/superpowers/specs/2026-12-01-requisitos-33b-design.md` (continua `2026-11-30-cronograma-33-design.md`).

## Global Constraints

- Nunca "·" nos textos de tela, PDF ou mensagens. Visual do design system "Konvex Jr" (Inter, marinho, laranja só acento, sem emoji), claro e escuro, 375 px.
- Tipos de requisito: `RF`, `RNF`, `RN`, `AC`, nessa ordem de exibição. Código = tipo + número com 2 dígitos no mínimo (`RF01`, `RF100`). Texto não vazio, até 1000 caracteres. Lote até 200.
- Número novo = maior do tipo no projeto + 1. Tipo não muda depois de criado; só o texto se edita.
- Requisito ligado a tarefa (inclusive na lixeira) não se exclui: 409 `REQUISITO_EM_USO`.
- Escrita de requisitos: `papelNoProjeto` ∈ {`lider`, `gestao`} (403); geral = 400 `PROJETO_GERAL_FIXO`. Leitura: acesso completo.
- Campos de cronograma da tarefa (`codigoFase`, `prontoQuando`, `horasEstimadas`, `dependeDe`, `requisitos`): só líder e gestão; **conferido só quando o valor muda** (PUT) ou vem preenchido (POST); geral isento. 403 `CRONOGRAMA_SO_LIDER`.
- Feriados nacionais fixos: 01/01 Confraternização Universal, 21/04 Tiradentes, 01/05 Dia do Trabalho, 07/09 Independência, 12/10 Nossa Senhora Aparecida, 02/11 Finados, 15/11 Proclamação da República, 20/11 Consciência Negra, 25/12 Natal. Móveis: Carnaval (Páscoa −48 e −47), Sexta-feira Santa (−2), Corpus Christi (+60).
- Erros: mensagens em `mensagensDeErro.ts` dizendo o campo; 400 nunca 500 por entrada inválida.
- Commits Conventional em português com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `npm run lint && npm run format:check` sem pipe antes de cada commit; reconstruir a API de dev (`docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`) antes de qualquer e2e.

## Review Focus

1. Duas criações de requisito ao mesmo tempo no mesmo projeto: códigos diferentes, sem 500 (teste de integração com `Promise.all`, Task 3).
2. Front antigo (em cache) manda PUT de tarefa com os mesmos `codigoFase`/`dependeDe` de membro: passa (teste HTTP, Task 5).
3. Excluir tarefa de vez (purga da lixeira e exclusão do projeto) com requisito ligado: não falha pela FK (integração, Task 4).
4. Texto colado com `;` no fim, espaços e linhas vazias: nenhum requisito vazio criado (teste de `dividirTexto`, Task 8, e de `GerirRequisitos`, Task 3).
5. Feriado nacional já cadastrado à mão pela diretoria: aparece uma vez só na grade e no PDF (teste de `comFeriadosNacionais`, Task 7).

---

## Backend (`~/BackendProjetosERP`)

### Task 1: Migração 036

**Files:**
- Create: `migrations/036_requisitos.sql`
- Test: `test/integracao/migracao036.int.ts` (modelo: `migracao035.int.ts`; migrar até o fim antes de usar repositório)

- [ ] **Step 1: teste** `migracao036`: depois de migrar, (a) inserir requisito RF 1 e repetir RF 1 no mesmo projeto = erro 23505; (b) ligar tarefa a requisito de outro projeto = 23503; (c) `DELETE` do requisito ligado = 23503; (d) `DELETE` da tarefa apaga a ligação; (e) evento de histórico tipo `requisitos` aceito; (f) tipo `XX` e texto `'  '` recusados por CHECK.
- [ ] **Step 2:** rodar `npx jest --runInBand --testMatch '**/test/integracao/migracao036.int.ts'` (com `DATABASE_URL_TESTE` da porta 5434): FAIL.
- [ ] **Step 3: migração**:
  - `ALTER TABLE tarefas ADD CONSTRAINT tarefas_codigo_projeto_unico UNIQUE (codigo, projeto_codigo);`
  - `requisitos_projeto` (spec 5.1): `tipo text CHECK (tipo IN ('RF','RNF','RN','AC'))`, `numero int CHECK (numero > 0)`, `texto varchar(1000) CHECK (btrim(texto) <> '')`, `criado_em timestamptz DEFAULT now()`, `UNIQUE (projeto_codigo, tipo, numero)`, `UNIQUE (codigo, projeto_codigo)`.
  - `tarefa_requisitos (tarefa_codigo, requisito_codigo, projeto_codigo)`, PK `(tarefa_codigo, requisito_codigo)`, FK `(requisito_codigo, projeto_codigo)` → requisitos sem ação (RESTRICT), FK `(tarefa_codigo, projeto_codigo)` → `tarefas (codigo, projeto_codigo)` `ON DELETE CASCADE`; índice em `requisito_codigo`.
  - CHECK `tarefa_eventos_tipo_valido` recriado com a lista da 035 + `'requisitos'`.
- [ ] **Step 4:** teste passa; `npm test` inteiro passa.
- [ ] **Step 5: commit** `db(projetos): migração 036 com requisitos do projeto`

### Task 2: Entidade e repositório de requisitos

**Files:**
- Create: `source/domain/entity/RequisitoProjeto.ts`, `source/domain/interfaces/RequisitoRepositoryInterface.ts`, `source/infra/repository/memory/RequisitoRepositoryMemory.ts`, `source/infra/repository/database/RequisitoRepositoryDatabase.ts`
- Modify: `RepositoryFactoryInterface.ts`, `MemoryRepositoryFactory.ts`, `DatabaseRepositoryFactory.ts` (método `criarRequisitoRepository()`), `mensagensDeErro.ts` (bloco `REQUISITO`)
- Test: `test/requisitoProjeto.test.ts`, `test/integracao/requisitos.int.ts`

**Interfaces (Produces):**
```ts
export type TipoRequisito = "RF" | "RNF" | "RN" | "AC";
export const TIPOS_REQUISITO: TipoRequisito[]; // na ordem de exibição
export const MAX_TEXTO_REQUISITO = 1000;
export default class RequisitoProjeto {
  readonly codigo: string; readonly codigoProjeto: string; readonly tipo: TipoRequisito;
  readonly numero: number; readonly texto: string; // texto já recortado
  constructor(codigoProjeto: string, tipo: string, numero: number, texto: string, codigo?: string); // 400 REQUISITO_TIPO_INVALIDO / REQUISITO_TEXTO_INVALIDO
  get rotulo(): string; // "RF01"
  comTexto(texto: string): RequisitoProjeto;
  toJSON(): { codigo, codigoProjeto, tipo, numero, texto, rotulo };
}
interface RequisitoRepositoryInterface {
  listarDoProjeto(codigoProjeto: string): Promise<RequisitoProjeto[]>; // ordem: TIPOS_REQUISITO, depois número
  buscarPorCodigo(codigo: string): Promise<RequisitoProjeto | null>;
  /** Trava o projeto (FOR NO KEY UPDATE), numera a partir do maior do tipo e grava todos. */
  criarVarios(codigoProjeto: string, tipo: TipoRequisito, textos: string[]): Promise<RequisitoProjeto[]>;
  editarTexto(codigo: string, texto: string): Promise<RequisitoProjeto>;
  /** Quantas tarefas (inclusive na lixeira) ligam o requisito. */
  contarTarefas(codigo: string): Promise<number>;
  excluir(codigo: string): Promise<void>;
}
```

- [ ] **Step 1: testes** unitários da entidade (tipo inválido, texto vazio/longo, `rotulo` de 1 → `RF01`, 100 → `RF100`) e do repositório em memória (numeração continua do maior; excluir o maior libera o número; ordem de listagem). Integração: os mesmos comportamentos no banco + `Promise.all` de duas `criarVarios` no mesmo projeto e tipo dá números distintos.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3:** implementar (padrão de `FaseProjetoRepositoryDatabase`; o banco faz `criarVarios` numa transação própria se não estiver em uma, travando `projetos` por `FOR NO KEY UPDATE`).
- [ ] **Step 4:** passam.
- [ ] **Step 5: commit** `feat(projetos): requisitos do projeto no domínio e repositórios`

### Task 3: Caso de uso e rotas de requisitos

**Files:**
- Create: `source/useCases/projetos/GerirRequisitos.ts`
- Modify: `source/infra/http/routes/ProjetoRoutes.ts` (perto das fases, linha ~245), `source/infra/http/swagger.ts`, `mensagensDeErro.ts`
- Test: `test/gerirRequisitos.test.ts`, `test/http/requisitos.test.ts`

**Interfaces (Produces):**
```ts
class GerirRequisitos {
  constructor(factory: RepositoryFactoryInterface);
  criar(projeto: Projeto, tipo: unknown, textos: unknown): Promise<RequisitoProjeto[]>; // geral = PROJETO_GERAL_FIXO; textos: lista de texto, recortados, vazios ignorados, nenhum = 400 REQUISITOS_VAZIOS; > 200 = 400 REQUISITOS_DEMAIS
  editar(projeto: Projeto, codigo: string, texto: unknown): Promise<RequisitoProjeto>; // de outro projeto = 404
  excluir(projeto: Projeto, codigo: string): Promise<void>; // ligado = ErroConflito REQUISITO_EM_USO(n)
}
```
Rotas (escrita: `carregarParaEscrita` + `papelNoProjeto` ∈ {lider, gestao}, senão 403 `REQUISITO.SEM_PERMISSAO` "Só o líder do projeto e a gestão editam os requisitos."):
- `GET /projetos/:codigo/requisitos` → `RequisitoProjeto[]` (JSON)
- `POST /projetos/:codigo/requisitos` `{ tipo, textos }` → criados
- `PUT /projetos/:codigo/requisitos/:requisito` `{ texto }` → editado
- `DELETE /projetos/:codigo/requisitos/:requisito` → 204/ok

- [ ] **Step 1: testes** do caso de uso (lote com `[" a ", "", "b"]` cria 2; tipo `"XX"` 400; geral 400; excluir ligado 409 com mensagem "ligado a 2 tarefas") e HTTP (membro 403 nos três de escrita, membro 200 no GET, gerente fora do projeto conforme `acessoAoProjeto`, cartão = 403 `PROJETO_SEM_ACESSO`, requisito de outro projeto no PUT/DELETE = 404).
- [ ] **Step 2:** falham.
- [ ] **Step 3:** implementar + swagger.
- [ ] **Step 4:** passam; `npm test`.
- [ ] **Step 5: commit** `feat(projetos): rotas dos requisitos do projeto`

### Task 4: Requisitos na tarefa

**Files:**
- Modify: `source/domain/entity/Tarefa.ts` (`DadosCronograma.requisitos?: string[]`, `readonly requisitos: string[]` sem repetição, incluído no getter `cronograma`), `TarefaRepositoryDatabase.ts` (ler e regravar `tarefa_requisitos` como `tarefa_dependencias`), `TarefaRepositoryMemory.ts`, `CriarTarefaInput.ts`/`EditarTarefaInput.ts` (`requisitos?: string[]`), `CriarTarefa.ts`, `EditarTarefa.ts`, `conferirCronograma.ts`, `TarefaRoutes.ts` (`lerCronograma` lê `requisitos`: lista de texto ou nulo = vazio; outro tipo = 400 `REQUISITOS_INVALIDOS`), `domain/service/historicoTarefa.ts` (evento `requisitos` quando a lista muda, com os rótulos antes/depois), mensagens.
- Test: `test/cronogramaTarefa.test.ts`, `test/historicoTarefa.test.ts`, `test/integracao/tarefas.int.ts`

**Interfaces (Produces):**
```ts
export async function conferirRequisitos(factory, projeto: Projeto, incluidos: string[]): Promise<void>; // só os novos; de outro projeto ou inexistente = 400 REQUISITO_INVALIDO; geral com algum = PROJETO_GERAL_FIXO
```
Resposta da tarefa ganha `requisitos: string[]` (códigos).

- [ ] **Step 1: testes**: criar e editar com requisitos do projeto grava e devolve; requisito de outro projeto 400; editar sem mandar `requisitos` mantém; mandar `null` limpa; histórico gera `requisitos`; integração: tarefa ligada vai à lixeira e o requisito segue com 409 ao excluir; purga da tarefa e `excluirDadosDoProjeto` não falham.
- [ ] **Step 2:** falham.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** passam (unitários + integração de tarefas e migrações antigas).
- [ ] **Step 5: commit** `feat(tarefas): tarefa ligada a requisitos do projeto`

### Task 5: Cronograma só do líder (regra no back)

**Files:**
- Modify: `source/shared/seguranca/regrasTarefa.ts` (`RegrasTarefa.cronograma: boolean` = `papel === "gestao" || papel === "lider" || (!!projeto?.geralDaArea && editar)`; `NADA.cronograma = false`), `TarefaRoutes.ts` (`pode.cronograma`; POST: `papel === "participante"`, projeto não geral e algum campo de cronograma preenchido = 403; PUT: passa `regras` como hoje), `EditarTarefa.ts` (com `input.regras` e `!regras.cronograma`, qualquer campo de cronograma **diferente** do atual = `ErroProibido(TAREFA.CRONOGRAMA_SO_LIDER, "CRONOGRAMA_SO_LIDER")`), mensagens ("Só o líder do projeto e a gestão mudam fase, pronto quando, horas, dependências e requisitos da tarefa.").
- Test: `test/regrasTarefa.test.ts` (ou o arquivo que já testa `regrasTarefa`), `test/http/tarefasCronograma.test.ts`

- [ ] **Step 1: testes**: participante criador muda o prazo da própria tarefa = 200; muda `codigoFase` = 403; reenvia o mesmo `codigoFase`, `dependeDe`, `prontoQuando` = 200; cria com `horasEstimadas` = 403, sem = 201; líder e gestão = 200; projeto geral: participante muda `prontoQuando` = 200; `pode.cronograma` na listagem certo para os três papéis.
- [ ] **Step 2:** falham.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** passam; `npm test` e integração.
- [ ] **Step 5: commit** `feat(tarefas): campos do cronograma só com líder e gestão`

### Task 6: Documentação do back

**Files:** `docs/GUIA_DE_USO.md` (Requisitos; quem edita o cronograma; feriados nacionais), `docs/sistema/06_documento_do_sistema.md` seção 3 (regra nova de permissão), `docs/PUBLICACAO.md` ("Publicação da sessão 33b": backup, back e front juntos, `Migração aplicada: 036_requisitos.sql`, `GET /api/projetos/x/requisitos` 401).

- [ ] **Step 1:** escrever; `npm run lint && npm run format:check`.
- [ ] **Step 2: commit** `docs(projetos): guia, regras e publicação da 33b`

## Frontend (`~/FrontendProjetosERP`)

### Task 7: Feriados nacionais

**Files:**
- Create: `src/lib/feriados.js`, `test/feriados.test.js`
- Modify: `src/components/Cronograma.jsx` (pausas somadas antes do `montarCronograma` e de `Barra`/PDF), `src/components/PausasKonvex.jsx` (bloco só leitura "Feriados nacionais de <ano>", seletor do ano atual e do próximo)

**Interfaces (Produces):**
```js
export function pascoa(ano) // 'AAAA-MM-DD' (algoritmo de Meeus/Jones/Butcher)
export function feriadosNacionais(ano) // [{ codigo: 'nacional-AAAA-MM-DD', nome, tipo: 'feriado', inicio, fim, nacional: true }] em ordem de data
export function comFeriadosNacionais(pausas, anoDe, anoAte) // cadastradas + nacionais dos anos; nacional cujo dia já é coberto por feriado cadastrado fica de fora
```
- [ ] **Step 1: testes**: `pascoa(2026) === '2026-04-05'`, `pascoa(2027) === '2027-03-28'`, `pascoa(2025) === '2025-04-20'`; 2026 tem Carnaval 16 e 17/02, Sexta-feira Santa 03/04, Corpus Christi 04/06, 13 itens; `comFeriadosNacionais([{tipo:'feriado',inicio:'2026-12-25',fim:'2026-12-25'}], 2026, 2026)` não repete o Natal; `diasUteis('2026-12-21','2026-12-25', comFeriadosNacionais([],2026,2026)) === 4`.
- [ ] **Step 2:** `npm test`: FAIL.
- [ ] **Step 3:** implementar; no Cronograma, anos = do ano de `projeto.dataInicio` ao ano seguinte ao de `projeto.dataFim` (ou do ano atual).
- [ ] **Step 4:** `npm test` passa.
- [ ] **Step 5: commit** `feat(projetos): feriados nacionais automáticos no cronograma`

### Task 8: Lib e serviço de requisitos

**Files:**
- Create: `src/lib/requisitos.js`, `src/services/requisitos.js`, `test/requisitos.test.js`
- Modify: `src/lib/apiMappers.js` (`requisitos: (task.requisitos || []).map(String)`), `src/services/tarefas.js` (`corpoTarefa`: manda `requisitos` só se a lista mudou; na criação só se não vazia; `papelNasTarefas` ganha `podeCronograma(t)` = `t?.pode ? Boolean(t.pode.cronograma) : organiza || geral`)

**Interfaces (Produces):**
```js
export const TIPOS = [{ id: 'RF', nome: 'Funcional' }, { id: 'RNF', nome: 'Não funcional' }, { id: 'RN', nome: 'Regra de negócio' }, { id: 'AC', nome: 'Critério de aceite' }]
export function dividirTexto(texto) // separa por ';' e quebras de linha, recorta, tira vazios
export function rotulo(r) // 'RF01'
export function ordenar(lista) // tipo na ordem de TIPOS, depois número
export function faixas(lista) // [{tipo:'RF',numero:4},{...5},{...6},{tipo:'RN',numero:1}] → 'RF04–06, RN01'
// services/requisitos.js: listar(pid), criar(pid, tipo, textos), editar(pid, codigo, texto), excluir(pid, codigo)
```
- [ ] **Step 1: testes**: `dividirTexto('a; b;\n\n c;')` → `['a','b','c']`; `faixas` com 4,5,6,8 → `'RF04–06, RF08'`; vazio → `''`; `corpoTarefa` sem mudança de requisitos não manda o campo.
- [ ] **Step 2–4:** falha, implementar, passa.
- [ ] **Step 5: commit** `feat(projetos): lib e serviço dos requisitos`

### Task 9: Visão Requisitos no projeto

**Files:**
- Create: `src/components/RequisitosProjeto.jsx`
- Modify: `src/pages/Projeto.jsx` (terceiro botão "Requisitos" ao lado de Kanban/Cronograma, fora do geral, `pt === 'requisitos'`, `?visao=requisitos`; requisitos carregados com `useCarregar` e chave `requisitos:${me}:${pid}:${completo}`, passados ao Cronograma e à ficha), `src/styles/*.css` se preciso, `src/styles/responsive.css`

Comportamento: lista agrupada por tipo (subtítulo com o nome do tipo), cada linha `RF01` + texto + quantas tarefas ligam (contadas das tarefas carregadas). "Novo requisito" (`papel.organiza`) abre `form` com Tipo e Texto; texto com `;` mostra "Serão criados N requisitos". Editar (só texto) e Excluir (`alerts.confirm`; se ligado, o botão fica desabilitado com título "Ligado a N tarefas"). Membro vê sem botões. Estado vazio com texto que explica o `;`.

- [ ] **Step 1:** implementar; `npm run lint`, `npm test`, `npm run build && npm run orcamento`.
- [ ] **Step 2: commit** `feat(projetos): visão Requisitos do projeto`

### Task 10: Ficha da tarefa e grade do cronograma

**Files:**
- Modify: `src/components/TaskModal.jsx` (prop `requisitos`; campo "Requisitos" com `Multi` mostrando `rotulo + texto`, só fora do geral; Fase, Pronto quando, Horas, Depende de e Requisitos num `fieldset disabled={!podeEditar || !podeCronograma}`, onde `podeCronograma = criando ? papel.organiza || geral : papel.podeCronograma(t)`), `src/components/Cronograma.jsx` (linha rápida e "Nova fase"/editar fase só com `papel.organiza`; coluna "Requisitos" opcional (`cr-opc`) com `faixas`)
- Test: `test/tarefasServico.test.js` (ou o arquivo de `papelNasTarefas`): `podeCronograma` com e sem `pode`.

- [ ] **Step 1:** teste de `podeCronograma`; falha; implementar; passa.
- [ ] **Step 2:** `npm run lint`, `npm test`.
- [ ] **Step 3: commit** `feat(projetos): requisitos na ficha e cronograma só do líder`

### Task 11: PDF com requisitos

**Files:**
- Modify: `src/components/CronogramaImpressao.jsx` (prop `requisitos`; Detalhado: coluna "Requisitos" com `faixas` depois de "Depende de"; as duas versões terminam com "Requisitos do projeto", agrupados por tipo, `rotulo` + texto, sem nada se a lista for vazia), `src/lib/cronogramaImpressao.js` se a lógica de páginas precisar, `src/components/Cronograma.jsx` (repassa)
- Test: `test/cronogramaImpressao.test.js` se houver função pura nova.

- [ ] **Step 1:** implementar; conferir `page.pdf` com `printBackground` no e2e da Task 12.
- [ ] **Step 2: commit** `feat(projetos): requisitos no PDF do cronograma`

### Task 12: e2e e levantamento

**Files:** Create `e2e/requisitos-33b.mjs` (modelo `e2e/cronograma-33a.mjs`).

Passos: (1) gerente líder abre projeto, Requisitos, cola `Login com e-mail; Cadastro de pets; ` como RF → RF01 e RF02; (2) cria RN; (3) liga RF01 e RF02 a uma tarefa pela ficha; (4) cronograma mostra "RF01–02"; (5) excluir RF01 desabilitado; (6) PDF Detalhado com a coluna e a lista; (7) membro da equipe: Requisitos sem botões, Cronograma sem linha rápida e sem "Nova fase", ficha com Fase/Requisitos desabilitados e Fim editável; (8) grade com Natal marcado como feriado sem cadastro; (9) 375 px escuro sem rolagem lateral.

- [ ] **Step 1:** reconstruir a API de dev, dados fictícios, Vite em 4173; rodar o e2e novo e `cronograma-33a.mjs` (ajustar se a linha rápida de membro era usada).
- [ ] **Step 2:** levantamento de 52 telas.
- [ ] **Step 3: commit** `test(projetos): e2e dos requisitos da 33b`
