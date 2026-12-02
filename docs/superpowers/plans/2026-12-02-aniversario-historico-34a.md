# Sessão 34a: aniversário e histórico pela própria pessoa (plano)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** data de nascimento obrigatória com tela de parabéns diária, e pedido de período passado pela própria pessoa com aprovação da gestão.

**Architecture:** migração 037 acrescenta duas colunas em `usuarios`, a tabela `pedidos_periodo` e três tipos de aviso. O pedido vive fora de `periodos_area`; aprovar cria o período real por `GerirPeriodosArea`. O front consulta os aniversariantes depois de entrar e mostra uma tela por cima do `Layout`.

**Tech Stack:** Express + TypeScript + `pg` (back); React 18 + Vite (front); Jest (back), `node:test` (front), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-02-aniversario-historico-34a-design.md`

## Global Constraints

- Repositórios: `~/BackendProjetosERP` e `~/FrontendProjetosERP`, branch `feat/sessao-34` nos dois.
- Antes de cada commit, nos dois: `npm run lint && npm run format:check` (sem pipe). Commits em Conventional Commits em português, até 72 caracteres, com `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Repositório novo = interface + versão em memória e em banco + método nas duas factories.
- Erros: `ErroValidacao` 400, `ErroProibido` 403, `ErroConflito` 409; mensagens em `mensagensDeErro.ts`.
- Regra nova de campo só é conferida quando o campo muda.
- Textos das telas: nunca usar "·"; não repetir informação; design system "Konvex Jr" (claro, escuro, 375 px).
- Datas na tela: `CampoData` (dd/mm/aaaa). A tela manda data ao meio-dia local; o back normaliza no dia (`lerData`).
- Ano de nascimento e idade nunca saem para quem não é a própria pessoa nem gere o cadastro dela.
- Pedido pendente nunca é lido por permissões, equipe do geral, liderança ou cargo exibido.
- Orçamento do pacote de entrada do front: 85 KB (`npm run build && npm run orcamento`); hoje 83.9. Tela de parabéns e confetes entram por `lazy()`.
- Sem e-mail nesta sessão.
- API de dev: reconstruir depois de cada commit do back antes do e2e (`KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`). Vite do ERP em `--port 4173 --strictPort`.

## Review Focus

1. Troca de conta na mesma aba: a resposta de aniversariantes ou de pedidos de A chega depois do login de B. Esperado: descartada.
2. Virada do dia e fuso: servidor em UTC, 22h de São Paulo. Esperado: o dia é o de São Paulo; quem viu ontem vê hoje de novo.
3. Nascimento em 29/02 em ano comum. Esperado: comemora em 28/02; em ano bissexto, só em 29/02.
4. Dois gestores decidem o mesmo pedido ao mesmo tempo, ou aprovam depois que a pessoa ganhou um período que cruza. Esperado: o segundo recebe 409; nunca dois períodos.
5. Nascimento vindo da tela com horário (`...T15:00:00Z`) e como `AAAA-MM-DD`. Esperado: mesmo dia gravado.

Cada item tem teste na tarefa dona do código (1: T6 e T7; 2 e 3: T2; 4: T4; 5: T2).

---

### Task 1: migração 037

**Files:**
- Create: `migrations/037_aniversario_pedidos.sql`
- Test: `test/integracao/migracao037.int.ts` (modelo: `migracao036.int.ts`)

**Interfaces:**
- Produces: `usuarios.nascimento DATE`, `usuarios.parabens_visto_em DATE`; `pedidos_periodo(codigo UUID PK, usuario_codigo FK CASCADE, area_codigo FK RESTRICT, cargo_codigo FK RESTRICT NULL, inicio DATE, fim DATE NOT NULL, situacao VARCHAR(10) CHECK IN ('pendente','aprovado','recusado') DEFAULT 'pendente', motivo_recusa TEXT, criado_em TIMESTAMPTZ DEFAULT now(), decidido_por FK SET NULL, decidido_em TIMESTAMPTZ, periodo_codigo FK periodos_area SET NULL)`, `CHECK (fim > inicio)`, índice em `(usuario_codigo)`; `avisos.pedido_codigo UUID REFERENCES pedidos_periodo ON DELETE CASCADE`; `avisos_tipo_check` recriado com os tipos atuais (copiar da 032/034) mais `periodo_para_aprovar`, `periodo_aprovado`, `periodo_recusado`.

- [ ] Teste: migra até a 036, insere pessoa e aviso antigo, migra a 037; confere colunas nulas, `INSERT` de pedido com `fim <= inicio` falha, tipo de aviso novo aceito, tipo inexistente recusado, excluir o pedido apaga o aviso dele. Não usar repositório atual antes de migrar até o fim.
- [ ] Rodar e ver falhar: `npx jest --runInBand --testMatch '**/test/integracao/migracao037.int.ts'` com `DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5434/konvex_teste`.
- [ ] Escrever a migração (só `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`; conferir se algum CHECK de avisos cita colunas, e mantê-lo).
- [ ] Rodar e ver passar. Commit `db(pessoas): migração 037 com nascimento e pedidos de período`.

### Task 2: nascimento e aniversariantes (back)

**Files:**
- Create: `source/domain/service/aniversario.ts`, `source/useCases/pessoas/Aniversariantes.ts`, `source/infra/http/routes/AniversarioRoutes.ts` (registrar onde as demais rotas são registradas)
- Modify: `source/domain/entity/Usuario.ts`, `source/useCases/pessoas/dadosPessoa.ts`, `source/infra/repository/database/UsuarioRepositoryDatabase.ts`, `source/infra/repository/database/carregadores.ts`, repositório de usuário em memória, interface do repositório, `source/useCases/pessoas/ObterPerfilPessoa.ts`, `source/infra/http/routes/UsuarioRoutes.ts`, rotas de `/auth/perfil`, `source/shared/erros/mensagensDeErro.ts`, `source/infra/http/swagger.ts`, `source/scripts` dos dados fictícios
- Test: `test/aniversario.test.ts`, `test/http/aniversariantes.http.test.ts`, acréscimos em `test/editarUsuario.test.ts` e no teste de pendências existente

**Interfaces:**
- Produces:
  - `diaDeSaoPaulo(agora: Date): string` (`AAAA-MM-DD`; reutilizar a função que a 32c já usa, se existir, em vez de criar outra).
  - `ehAniversarioEm(nascimento: Date, dia: string): boolean` (29/02 → 28/02 em ano comum).
  - `nascimentoValido(nascimento: Date, hoje: string): boolean` (14 a 100 anos completos).
  - `Usuario.nascimento: Date | null`, `Usuario.parabensVistoEm: string | null`.
  - `pendenciasPerfil` devolve também `"nascimento"`.
  - Repositório de usuário: `marcarParabensVisto(codigo: string, dia: string): Promise<void>`.
  - `GET /aniversariantes/hoje` → `{ dia: string, visto: boolean, pessoas: { codigo, nome, foto, cargo: string | null }[] }` (`cargo` = texto de `cargoExibido`, como no topo); `POST /aniversariantes/visto` → 204.
  - JSON da pessoa: `nascimento` (`AAAA-MM-DD`) só em `/auth/me`, login, retomar, `PUT /auth/perfil` e nas respostas de `/usuarios*` para quem `podeGerirPessoa`; `aniversario` (`MM-DD`) em `GET /usuarios/:codigo/perfil` para todos. `Usuario.toJSON` não manda `nascimento` por padrão (mesmo padrão do telefone do cliente na 31b: método próprio para a resposta completa).
  - Erro 400 `NASCIMENTO_INVALIDO`; a própria pessoa não apaga (400 `NASCIMENTO_OBRIGATORIO`), só confere quando muda.

- [ ] Testes de `aniversario.test.ts`: `ehAniversarioEm(2000-02-29, '2027-02-28') === true`, `(…, '2028-02-28') === false`, `(…, '2028-02-29') === true`; `diaDeSaoPaulo(new Date('2026-12-03T01:30:00Z')) === '2026-12-02'`; `nascimentoValido` com 13 anos falso, 14 verdadeiro, 101 falso.
- [ ] Testes HTTP: nascimento gravado igual com `2001-03-15` e `2001-03-15T15:00:00Z`; outro membro lendo o perfil recebe `aniversario: '03-15'` e não recebe `nascimento`; gestor acima recebe `nascimento`; `GET /usuarios` de membro não traz `nascimento`; pessoa sem nascimento tem `pendenciasPerfil` com `nascimento`; `hoje` lista só ativos na EJ; `visto` falso → `POST visto` → verdadeiro; com relógio no dia seguinte, falso de novo; editar outro campo de quem não tem nascimento não dá 400.
- [ ] Ver falhar, implementar, ver passar (`npm test`).
- [ ] Dados fictícios: todos com nascimento, um aniversariante "hoje" (calculado na hora do script), Paula Pendente sem.
- [ ] Commit `feat(pessoas): data de nascimento obrigatória e aniversariantes do dia`.

### Task 3: repositório de pedidos de período

**Files:**
- Create: `source/domain/entity/PedidoPeriodo.ts`, `source/domain/interfaces/PedidoPeriodoRepositoryInterface.ts`, `source/infra/repository/memory/PedidoPeriodoRepositoryMemory.ts`, `source/infra/repository/database/PedidoPeriodoRepositoryDatabase.ts`
- Modify: `RepositoryFactoryInterface.ts`, `MemoryRepositoryFactory.ts`, `DatabaseRepositoryFactory.ts`, `AvisoRepositoryInterface.ts` e as duas versões (campo `codigoPedido`, tipos novos)
- Test: `test/pedidoPeriodoRepository.test.ts` (memória), `test/integracao/pedidosPeriodo.int.ts` (banco, mesmos casos)

**Interfaces:**
- Produces:
  - `class PedidoPeriodo { codigo; codigoUsuario; area: {codigo,nome}; cargo: {codigo,nome,posicao} | null; inicio: Date; fim: Date; situacao: 'pendente'|'aprovado'|'recusado'; motivoRecusa: string | null; criadoEm: Date; decididoPor: string | null; decididoEm: Date | null; codigoPeriodo: string | null }`.
  - `criarPedidoPeriodoRepository()` com `criar(p)`, `buscarPorCodigo(codigo)`, `listarDe(codigoUsuario)`, `travar(codigo)` (`FOR UPDATE`; na memória devolve o pedido), `decidir(codigo, { situacao, motivoRecusa, decididoPor, decididoEm, codigoPeriodo })`, `excluir(codigo)`.
  - Avisos: `TipoAviso` ganha os três tipos; `criarVarios` aceita `codigoPedido: string | null`; `excluirDoPedido(codigoPedido: string, tipo?: TipoAviso): Promise<void>`.

- [ ] Testes (mesma lista nas duas versões): criar e listar; `decidir` grava os campos; `excluir`; `excluirDoPedido` tira só os avisos daquele pedido.
- [ ] Ver falhar, implementar, ver passar. Commit `feat(pessoas): repositório dos pedidos de período`.

### Task 4: pedir, cancelar, aprovar e recusar (back)

**Files:**
- Create: `source/useCases/pessoas/GerirPedidosPeriodo.ts`
- Modify: `source/infra/http/routes/UsuarioRoutes.ts`, `source/useCases/avisos/registrarAvisos.ts`, `source/useCases/avisos/ConsultarAvisos.ts`, `source/domain/entity/PeriodoArea.ts` (se precisar exportar a conferência de sobreposição), `mensagensDeErro.ts`, `swagger.ts`
- Test: `test/http/pedidosPeriodo.http.test.ts`, acréscimos em `test/avisos.http.test.ts`, `test/integracao/pedidosPeriodo.int.ts` (corrida)

**Interfaces:**
- Consumes: Task 3; `GerirPeriodosArea.criar`, `validarNovoPeriodo`, `exigirGerirPessoa`, `exigirDarCargo`, `podeGerirPessoa`.
- Produces:
  - `GerirPedidosPeriodo(factory, hoje?)`: `listar(codigoUsuario)`, `pedir(codigoUsuario, entrada: { codigoArea, codigoCargo?, inicio, fim })`, `cancelar(codigoUsuario, codigoPedido)`, `aprovar(codigoUsuario, codigoPedido, gestor: UsuarioAutenticado)`, `recusar(codigoUsuario, codigoPedido, motivo, gestor)`.
  - Rotas da spec (seção 5). Cada pedido sai com `podeDecidir: boolean` (por quem pede a lista) e `decididoPorNome`.
  - `GET /usuarios/:codigo/perfil` ganha `podePedirPeriodo: boolean` (é a própria pessoa e não gere os próprios períodos).
  - Erros: 409 `PEDIDO_SOBREPOSTO`, 409 `PEDIDO_JA_DECIDIDO`, 400 `PEDIDO_SO_PASSADO` (fim ausente ou depois de hoje), 400 `PEDIDO_LIMITE` (20 pendentes), 400 `MOTIVO_OBRIGATORIO`, 403 para quem não é a pessoa (pedir, cancelar) ou não pode decidir.
  - `GET /avisos`: `acao` ganha itens `{ tipo: 'periodo_para_aprovar', pessoa: { codigo, nome, foto }, pedido: { codigo, area, cargo, inicio, fim } }`; `novidades` ganha `periodo_aprovado` e `periodo_recusado` com `pedido` (e `motivo` no recusado). Pedido que sumiu = aviso ignorado.

Regras que os testes fixam:
- `listar`: própria pessoa ou quem gere; pendentes + recusados com `decididoEm` nos últimos 30 dias; os demais 403.
- `aprovar`: `emTransacao`; `travar` o pedido; situação diferente de `pendente` = 409; cria o período com `GerirPeriodosArea` da transação (autor = gestor); `decidir`; tira `periodo_para_aprovar` do pedido; grava `periodo_aprovado` para quem pediu. Falha de validação do período = 409 com a mensagem da regra, pedido segue pendente.
- Destinatários de `periodo_para_aprovar`: ativos na EJ, sem convite pendente, com `pessoas.gerir` nas permissões efetivas, acima da pessoa e (se houver) acima do cargo pedido; nunca quem pediu.

- [ ] Testes HTTP: membro pede e vê o pedido; outro membro recebe 403 em listar e pedir por ela; `fim` amanhã = 400; cruzar com período real na mesma área = 409; dois pedidos cruzados = 409; gerente acima aprova → período aparece em `GET /periodos`, pedido some da lista, aviso `periodo_aprovado` para a pessoa e `periodo_para_aprovar` some do gerente; gestor abaixo do cargo pedido = 403; recusar sem motivo = 400; recusado aparece com motivo; aprovar duas vezes = 409; cancelar tira os avisos; pedido pendente não muda `areas`, `cargo` nem permissões da pessoa (comparar `/auth/me` antes e depois).
- [ ] Integração (banco): duas aprovações em paralelo → uma 200, outra 409, um período só; aprovar depois de a gestão lançar período que cruza → 409 e pedido pendente.
- [ ] Ver falhar, implementar, ver passar (`npm test` e integração inteira). Commit `feat(pessoas): pedido de período pela própria pessoa com aprovação`.

### Task 5: documentação do back

**Files:** `docs/GUIA_DE_USO.md`, `docs/sistema/06_documento_do_sistema.md` (seção 3), `docs/PUBLICACAO.md` ("Publicação da sessão 34a": backup, back e front juntos, `Migração aplicada: 037_aniversario_pedidos.sql`, `GET /api/aniversariantes/hoje` 401; aviso: todos passam por "Complete seu perfil").

- [ ] Escrever; `npm run lint && npm run format:check`. Commit `docs(pessoas): aniversário e pedido de período no guia e na publicação`.

### Task 6: nascimento e parabéns (front)

**Files:**
- Create: `src/lib/aniversario.js`, `src/services/aniversario.js`, `src/components/Parabens.jsx`, `src/components/Confetes.jsx`
- Modify: `src/pages/CompletarPerfil.jsx`, `src/pages/Perfil.jsx`, formulário de edição de pessoa em Pessoas (`corpoEdicaoPessoa`/`corpoEdicaoPerfil`), `src/components/Layout.jsx`, `src/styles/components.css`, `src/styles/responsive.css`, `apiMappers` se a pessoa passa por ele
- Test: `test/aniversario.test.js`, acréscimos em `test/pessoas.test.js`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `textoAniversario('03-15') === '15 de março'`; `tituloParabens(pessoas, meuCodigo)`: um e sou eu → `'Parabéns, Bia!'` (primeiro nome); um e não sou eu → `'Hoje é aniversário de Bia Barros'`; vários → `'Aniversariantes de hoje'`; `erroNascimento(iso, hojeISO)` (vazio, futuro, fora de 14 a 100 anos → texto; senão `''`).
  - `aniversario.hoje()`, `aniversario.visto()`.
  - `<Parabens me={me} />` montado no `Layout` por `lazy()`, só sem pendências: consulta `hoje()`, descarta resposta se `me` mudou, não mostra nada em erro; com pessoas e `visto === false`, tela cheia (`role="dialog"`, `aria-modal`, foco no botão "Continuar", Esc fecha); fechar chama `visto()` sem esperar.
  - `<Confetes />`: canvas próprio, cerca de 4 s, cores dos tokens da Konvex, não renderiza com `prefers-reduced-motion: reduce`.

- [ ] Testes de `aniversario.test.js` com os valores acima; `corpoEdicaoPerfil` só manda `nascimento` quando mudou.
- [ ] Ver falhar, implementar, ver passar (`npm test`, `npm run lint`, `npm run build && npm run orcamento`).
- [ ] "Complete seu perfil" e "Meu perfil": campo "Data de nascimento" com `CampoData`; Perfil não deixa apagar; perfil mostra "Aniversário" com `textoAniversario`.
- [ ] Commit `feat(pessoas): data de nascimento e tela de parabéns`.

### Task 7: pedidos de período e sininho (front)

**Files:**
- Create: `src/components/PedidosPeriodo.jsx`
- Modify: `src/components/AreasPessoa.jsx`, `src/lib/periodos.js`, `src/services/pessoas.js`, `src/lib/avisos.js`, `src/components/Avisos.jsx`, tela de perfil que monta `AreasPessoa`
- Test: acréscimos em `test/periodos.test.js` e `test/avisos.test.js`

**Interfaces:**
- Consumes: Task 4.
- Produces:
  - `erroPedido({ inicio, fim }, hojeISO)`: fim vazio → `'Informe quando o período terminou.'`; fim depois de hoje → `'O pedido é só para períodos já encerrados.'`; fim ≤ início → texto de `erroDatas`.
  - `pessoas.pedidosPeriodo(codigo)`, `.pedirPeriodo(codigo, corpo)`, `.cancelarPedido(codigo, pedido)`, `.aprovarPedido(codigo, pedido)`, `.recusarPedido(codigo, pedido, motivo)`.
  - `lib/avisos.js`: `seloAcao`, `tituloAcao`, `detalheAcao`, `destinoAcao`, `fraseNovidade`, `destinoAviso` tratam os três tipos. Ação: selo "Aprovar período", título = nome da pessoa, detalhe = `rotuloArea` + datas, destino `/perfil/<codigo>` (conferir a rota real do perfil de outra pessoa). Novidades: "Seu período em <área> foi aprovado" e "Seu pedido de período em <área> foi recusado: <motivo>", destino o próprio perfil.
  - `PedidosPeriodo`: lista dentro do cartão de áreas; pendente com selo "Aguardando aprovação"; a própria pessoa vê "Cancelar" (com `alerts.confirm`); quem tem `podeDecidir` vê "Aprovar" e "Recusar" (motivo pedido por `alerts`, obrigatório); recusado mostra "Recusado: <motivo>". Botão "Pedir inclusão de período" quando `podePedirPeriodo`. Depois de qualquer ação, recarrega pedidos e períodos (`onMudou`). Resposta de outra pessoa descartada.

- [ ] Testes: `erroPedido` com os textos acima; funções de avisos para os três tipos.
- [ ] Ver falhar, implementar, ver passar. Lint, build, orçamento.
- [ ] Commit `feat(pessoas): pedido de período no perfil e avisos no sininho`.

### Task 8: e2e e levantamento

**Files:** Create `e2e/aniversario-34a.mjs` (front); ajustar `e2e/perfil-obrigatorio.mjs` (campo novo).

- [ ] Passos, tudo pela tela: (1) Paula entra, cai em "Complete seu perfil", preenche inclusive o nascimento e segue; (2) pessoa com aniversário hoje nos dados fictícios entra e vê "Parabéns, <nome>!"; "Continuar"; F5 não mostra de novo; (3) Sair, outra pessoa entra na mesma aba e vê "Hoje é aniversário de ..."; (4) membro pede período passado no perfil e vê "Aguardando aprovação"; (5) Sair, gerente entra, sininho mostra "Aprovar período", abre o perfil e aprova; (6) membro vê a novidade e o período na lista; (7) outro pedido, gerente recusa com motivo, membro vê o motivo; (8) 375 px escuro: tela de parabéns e lista de pedidos sem rolagem lateral.
- [ ] Reconstruir a API de dev, `dados:ficticios`, rodar o e2e novo, `perfil-obrigatorio.mjs`, `areas.mjs`, `avisos-32c.mjs` e o levantamento (52 telas, 4 papéis).
- [ ] Commit `test(pessoas): e2e da sessão 34a`.

### Task 9: fechamento

- [ ] Revisão final da branch nos dois repos (pedir: troca de conta na mesma aba; "dá para fazer pela tela?"; datas com horário vindas da tela; contorno de regra pela API; link do sininho com a pessoa deslogada).
- [ ] Corrigir achados, CI local verde, push, um PR por repositório.
- [ ] Atualizar "Onde estamos" do `CLAUDE.md`, `.konvex/acompanhamento.md`, `.konvex/roteiro.md`; copiar o acompanhamento para `~/Downloads`.
