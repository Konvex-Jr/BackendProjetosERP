# Certificado por projeto (sessão 36) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a pessoa gera o PDF do próprio certificado de um projeto concluído, com carga horária somada das tarefas e as linhas de assinatura do presidente e do professor orientador configuradas pela gestão.

**Architecture:** back calcula (função pura `montarCertificado`) e confere acesso; front imprime pelo navegador (`useImprimirAoMontar`), como o PDF dos requisitos. Configuração numa tabela de uma linha (migração 040), no padrão de `config_avisos`.

**Tech Stack:** Express + TypeScript + `pg` (back); React 18 + Vite (front); Jest (back), `node:test` (front), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-04-certificado-36-design.md`

## Global Constraints
- Nunca usar "·" nos textos das telas e do PDF.
- Design system Konvex Jr (Inter, marinho, laranja só acento, sem emoji); telas responsivas, claro e escuro.
- Commits em português, Conventional Commits, escopo `projetos` (back) e `ui` (front); `npm run lint && npm run format:check` antes de commitar (lint sem pipe; no back `npx eslint . --ignore-pattern '.konvex/**'`).
- Erros: `ErroValidacao` 400 com código, `ErroProibido` 403; mensagens em `mensagensDeErro.ts` (nova seção `CERTIFICADO`).
- Orçamento do pacote de entrada do front: 85 KB (`npm run build && npm run orcamento`); a impressão e o cartão entram por `lazy()` se precisar.

## Review Focus
- Ex-membro (participação com `dataSaida`) gera o certificado; quem nunca esteve na equipe recebe 404, não 403 (não revelar o projeto). Teste no Task 3.
- Pessoa com duas participações (saiu e voltou): período = menor entrada e maior saída; saída nula em qualquer uma = fim do projeto. Teste no Task 2.
- Tarefa concluída na lixeira não conta; tarefa concluída de outra pessoa não conta; tarefa aberta da pessoa não conta. Teste no Task 2.
- `horas_estimadas` decimal (`numeric` volta string do `pg`): soma 1,5 + 2 = 3,5, não "1.52". Teste de integração no Task 3.
- Troca de conta na mesma aba: o cartão Certificados não mostra a lista da pessoa anterior (chave da memória com `me`). Passo no e2e do Task 6.

---

### Task 1: configuração do certificado (back)

**Files:**
- Create: `migrations/040_config_certificado.sql`, `source/domain/interfaces/ConfigCertificadoRepositoryInterface.ts`, `source/infra/repository/memory/ConfigCertificadoRepositoryMemory.ts`, `source/infra/repository/database/ConfigCertificadoRepositoryDatabase.ts`, `source/useCases/config/SalvarConfigCertificado.ts`, `test/configCertificado.http.test.ts`, `test/integracao/migracao040.int.ts`
- Modify: `RepositoryFactoryInterface.ts`, `MemoryRepositoryFactory.ts`, `DatabaseRepositoryFactory.ts`, `source/infra/http/routes/ConfiguracaoRoutes.ts`, `source/shared/erros/mensagensDeErro.ts`, `source/infra/http/swagger.ts`

**Interfaces:**
- Produces: `interface ConfigCertificado { presidenteNome: string; orientadorNome: string }`; repo `obter(): Promise<ConfigCertificado>`, `salvar(c): Promise<void>`; factory `criarConfigCertificadoRepository()`; `GET/PUT /config/certificado`.

- [ ] Migração 040: tabela `config_certificado (id smallint PRIMARY KEY CHECK (id = 1), presidente_nome text NOT NULL DEFAULT '', orientador_nome text NOT NULL DEFAULT '')` + `INSERT ... VALUES (1)`.
- [ ] Teste HTTP (copiar o molde de `test/configAvisos.http.test.ts`): sem login 401; membro 403 em GET e PUT; diretor (`config.estrutura`) lê `{ presidenteNome: "", orientadorNome: "" }`; PUT `{ presidenteNome: "  Ana Souza ", orientadorNome: "Prof. Rui Lima" }` devolve e grava aparado; nome com 121 caracteres = 400 `NOME_CERTIFICADO_INVALIDO`; campo não string = 400 mesmo código. Vazio é aceito (apagar).
- [ ] Rodar: `npx jest test/configCertificado.http.test.ts` → FAIL.
- [ ] Implementar `SalvarConfigCertificado` (`obter(quem)` e `execute({ presidenteNome, orientadorNome, quem })`, ambos com `exigirPermissao(quem, Permissao.CONFIG_ESTRUTURA, ...)`), repositórios, factories, rotas e swagger.
- [ ] Teste de integração `migracao040.int.ts`: migrar até o fim, linha id 1 existe com nomes vazios; `salvar`/`obter` no repositório de banco ida e volta. Rodar com `npx jest --runInBand --testMatch '**/test/integracao/migracao040.int.ts'` contra `postgresql://postgres:postgres@localhost:5434/konvex_teste`.
- [ ] `npm test` passa; commit `feat(projetos): configuração do certificado (migração 040)`.

### Task 2: cálculo do certificado (função pura)

**Files:**
- Create: `source/domain/service/certificado.ts`, `test/certificado.test.ts`

**Interfaces:**
- Produces:
  - `montarCertificado(projeto: Projeto, tarefas: Tarefa[], codigoUsuario: string): DadosCertificado | null` (null = a pessoa nunca esteve na equipe).
  - `interface DadosCertificado { codigoProjeto: string; projeto: string; classe: string | null; pessoa: string; inicio: string; fim: string; horas: number; tarefasConcluidas: number; tarefasSemHoras: number; destaques: string[] }` (datas `AAAA-MM-DD`).

- [ ] Testes (`test/certificado.test.ts`, entidades montadas como nos testes de domínio existentes):
  - pessoa fora das participações → `null`.
  - participação 10/02 a 20/05 em projeto 01/03 a 30/04 → `inicio "…-03-01"`, `fim "…-04-30"`.
  - duas participações (01/03 a 10/03 e 01/04 sem saída) → `inicio` 01/03, `fim` = fim do projeto.
  - horas: concluídas da pessoa com 1,5 e 2 e uma sem horas → `horas 3.5`, `tarefasConcluidas 3`, `tarefasSemHoras 1`; tarefa aberta da pessoa e concluída de outra não contam; tarefa com `excluidaEm` (lixeira) não conta (conferir o nome real do campo na entidade `Tarefa`).
  - `destaques`: 7 concluídas → 5 títulos, maiores horas primeiro, empate pelo título (`localeCompare` pt-BR); sem horas vão ao fim.
  - `horas` com uma casa: 0.1 + 0.2 → 0.3.
- [ ] Rodar → FAIL; implementar; rodar → PASS.
- [ ] Commit `feat(projetos): cálculo do certificado por projeto`.

### Task 3: rotas do certificado

**Files:**
- Create: `source/useCases/projetos/EmitirCertificado.ts`, `source/infra/http/routes/CertificadoRoutes.ts`, `test/certificado.http.test.ts`, `test/integracao/certificado.int.ts`
- Modify: `source/modulos/registro.ts` (registrar `CertificadoRoutes` junto de `RelatoriosRoutes`), `mensagensDeErro.ts`, `swagger.ts`, `docs/GUIA_DE_USO.md`, `docs/sistema/06_documento_do_sistema.md` (seção 3: quem gera)

**Interfaces:**
- Consumes: Task 1 (`criarConfigCertificadoRepository`), Task 2 (`montarCertificado`).
- Produces:
  - `GET /certificados` → `[{ codigoProjeto, projeto, classe, inicio, fim, horas, tarefasSemHoras }]`, projetos `concluido` e não gerais de `listarPorMembro(eu)` (participação atual ou antiga), ordenados por `fim` decrescente.
  - `GET /certificados/projetos/:codigo` → `DadosCertificado & { presidenteNome, orientadorNome }`.

- [ ] Testes HTTP: sem login 401; projeto inexistente ou sem participação = 404; projeto não concluído = 400 `PROJETO_NAO_CONCLUIDO`; geral = 404; config com um nome vazio = 400 `CERTIFICADO_SEM_CONFIGURACAO` (a lista `GET /certificados` funciona mesmo assim); ex-membro de projeto concluído = 200 com horas; trainee também gera (sem exigir permissão: é o próprio certificado); lista não traz projeto em andamento.
- [ ] Rodar → FAIL; implementar `EmitirCertificado` (`listar(quem)`, `obter(codigo, quem)`; tarefas por `listarPorProjeto(codigo)`, que já esconde a lixeira); rodar → PASS.
- [ ] Integração `certificado.int.ts` no banco: tarefa com `horas_estimadas` 1.5 e 2 → `horas` 3.5 (número); ex-membro aparece em `GET /certificados`.
- [ ] `npm test`, integração (UTC e `TZ=America/Sao_Paulo`), lint, format. Commit `feat(projetos): certificado do projeto concluído`.

### Task 4: aba Certificado em Configurações (front)

**Files:**
- Create: `src/services/certificados.js`, `test/certificado.test.js`
- Modify: `src/lib/permissoes.js` (ABAS: `['certificado', 'Certificado', 'config.estrutura']` depois de Pausas), `src/pages/Configuracoes.jsx`

**Interfaces:**
- Produces: `certificados = { listar(), obter(codigo), config(), salvarConfig({ presidenteNome, orientadorNome }) }` em `src/services/certificados.js`.

- [ ] Aba carrega `certificados.config()` junto das demais (mesma chave `veAvisos`); mostra os dois nomes ("Presidente", "Professor orientador"; vazio = "Não informado") e botão Editar que abre `FormModal` com os dois campos (máx. 120). Toast "Nomes salvos".
- [ ] `npm test`, lint, format; commit `feat(ui): aba Certificado em Configurações`.

### Task 5: cartão Certificados no perfil e PDF

**Files:**
- Create: `src/lib/certificado.js`, `src/components/CertificadoImpressao.jsx`, `src/components/CartaoCertificados.jsx`
- Modify: `src/pages/Perfil.jsx` (`{meu && <CartaoCertificados />}` perto de `CartaoGoogle`), CSS da impressão (onde estão `.imp-req`), `test/certificado.test.js`

**Interfaces:**
- Consumes: Task 3 (respostas), Task 4 (serviço).
- Produces: `textoCertificado(d): string` e `textoHoras(n): string` em `src/lib/certificado.js`.

- [ ] Testes de `src/lib/certificado.js`: `textoHoras(3.5)` = `"3,5 horas"`, `textoHoras(1)` = `"1 hora"`, `textoHoras(0)` = `"0 horas"`; `textoCertificado` = `"Certificamos que Ana Souza participou do projeto Site da Padaria, da Konvex Jr, de 1 de março de 2026 a 30 de abril de 2026, com carga horária de 3,5 horas."` (datas por `longa` de `lib/cronogramaImpressao`); sem "·".
- [ ] `CartaoCertificados`: `useCarregar(certificados.listar, [me], { chave: \`certificados:${me}\` })`; sem itens = "Os certificados aparecem aqui quando um projeto de que você participou é concluído."; cada item mostra projeto, período e horas, aviso "N tarefas sem horas estimadas contam como 0" quando `tarefasSemHoras > 0`, e botão "PDF" que chama `obter` e monta a impressão; erro `CERTIFICADO_SEM_CONFIGURACAO` mostra `error.message`.
- [ ] `CertificadoImpressao` (lazy): A4 paisagem, logo, título "Certificado", `textoCertificado`, "Atividades: concluiu N tarefas, entre elas: ..." (só se houver destaques), local e data de geração, duas linhas de assinatura com nome e "Presidente" / "Professor orientador"; rodapé "Documento gerado no sistema interno da Konvex Jr.".
- [ ] `npm test`, lint, format, `npm run build && npm run orcamento` (≤ 85 KB). Commit `feat(ui): certificado do projeto no perfil`.

### Task 6: e2e e fechamento

**Files:**
- Create: `e2e/certificado-36.mjs` (front)

- [ ] Reconstruir a API de dev (`KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`) e dados fictícios.
- [ ] e2e (chama `parabensJaVisto()`): diretora preenche os nomes na aba Certificado; pela API, conclui um projeto em que um membro participou com tarefa de horas estimadas; membro abre Meu perfil, vê o cartão e gera o PDF (texto do portal com o nome, as horas, os dois nomes; sem "·"); Sair e entrar como outra pessoa na mesma aba: o cartão não mostra o projeto do primeiro; 375 px escuro sem estouro.
- [ ] Levantamento de 52 telas ok.
- [ ] Revisão final da branch (pedir: troca de conta na mesma aba; datas com horário vindas da tela; dá para fazer pela tela?).
- [ ] PRs nos dois repositórios; seção "Publicação da sessão 36" no `docs/PUBLICACAO.md` (backup, back e front juntos, `Migração aplicada: 040_config_certificado.sql`, `GET /api/certificados` 401, diretoria preenche os nomes).
