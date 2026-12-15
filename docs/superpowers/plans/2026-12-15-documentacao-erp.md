# Documentação como projeto no ERP: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um script que monta, pela API, o projeto interno "ERP Konvex" (requisitos, fases, tarefas, Biblioteca) a partir de arquivos do repositório, repetível sem duplicar.

**Architecture:** conteúdo em JSON e Markdown no repositório; funções puras decidem o que criar, atualizar ou excluir comparando o conteúdo com o estado lido da API; uma casca fina faz login, lê, mostra o plano e só grava com `--gravar`. Nada de código novo no produto.

**Tech Stack:** TypeScript (compilado para `dist/` como `conferirAnexos.ts`), `fetch` do Node 20, Jest.

**Spec:** `docs/superpowers/specs/2026-12-15-documentacao-erp-design.md`

## Global Constraints
- Só backend. Nenhuma rota, migração ou tela nova.
- Nunca usar "·" em textos que aparecem no ERP (regra do usuário).
- Nada de VPS, `.env`, segredos ou comandos de publicação no conteúdo.
- Conteúdo de item da Biblioteca até 50000 caracteres (`ItemBiblioteca`); nome de fase até 80, entrega até 300 (`FaseProjeto`).
- Sigilo da Biblioteca: `todos` só no guia de uso; demais `gestao`. Tags `documentacao` e `erp`.
- Produção exige `--confirmar` além de `--gravar`; sem `--gravar` o script só lista.
- Commits em português, Conventional Commits, escopo `modulos` (script) ou `projetos` (conteúdo), rodapé `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `npx eslint . --ignore-pattern '.konvex/**' && npm run format:check` antes de cada commit.

## Review Focus
- Rodar duas vezes seguidas: a segunda deve listar zero mudanças (teste de `planejar*` com estado igual ao conteúdo; conferido na stack de dev no Task 4).
- Item criado à mão no projeto (requisito, tarefa, item da Biblioteca com título fora da lista) não é tocado (teste em `planejarPorChave` e `planejarRequisitos`).
- Requisito removido do arquivo mas ligado a tarefa: só listado, nunca excluído (teste com `tarefas > 0`).
- Documento acima de 50000 caracteres dividido em partes, cada uma ≤ 50000, sem cortar no meio de seção `##` quando possível (teste em `dividirMarkdown`).
- `API_URL` de produção sem `--confirmar`: recusa antes do login (teste em `lerOpcoes`).

---

### Task 1: Funções puras de planejamento

**Files:**
- Create: `source/scripts/documentacaoErp/planejar.ts`
- Test: `test/documentacaoErp.test.ts`

**Interfaces:**
- Produces:
  - `type Acao<T> = { tipo: "criar"; item: T } | { tipo: "atualizar"; codigo: string; item: T } | { tipo: "excluir"; codigo: string; rotulo: string } | { tipo: "manter_ligado"; codigo: string; rotulo: string }`
  - `planejarPorChave<T>(desejados: T[], existentes: { codigo: string; chave: string; igual: (d: T) => boolean }[], chaveDe: (d: T) => string): Acao<T>[]` — cria o que falta, atualiza o que mudou, ignora existentes cuja chave não está nos desejados (nunca exclui).
  - `planejarRequisitos(desejados: { tipo: string; texto: string }[], existentes: { codigo: string; tipo: string; texto: string; tarefas: number }[], criadosPeloScript: Set<string>): Acao<{ tipo: string; texto: string }>[]` — casa por `tipo + texto` exato; existente que não está nos desejados e cujo texto está em `criadosPeloScript` vira `excluir` (ou `manter_ligado` se `tarefas > 0`); os demais ficam intocados.
  - `dividirMarkdown(titulo: string, md: string, limite = 50000): { titulo: string; conteudo: string }[]` — um item se couber; senão parte por seções `## ` em blocos ≤ limite, títulos `"<titulo> (parte N de M)"`; seção maior que o limite é cortada em parágrafos.
  - `resumir(acoes: Acao<unknown>[]): { criar: number; atualizar: number; excluir: number; manter_ligado: number }`

`criadosPeloScript` = textos do `requisitos.json` atual mais os de `docs/sistema/projeto-erp/requisitos-antigos.json` (quem tira um requisito do arquivo move o texto para lá). Assim o script só exclui o que ele mesmo criou, e um requisito feito à mão nunca é excluído.

- [ ] **Step 1: Testes que falham**

```ts
describe("planejarPorChave", () => {
  it("cria o que falta e atualiza o que mudou", ...);           // desejados [A,B], existente A diferente -> [atualizar A, criar B]
  it("não toca existente fora da lista", ...);                   // existente "Feito à mão" -> nenhuma ação
  it("estado igual = zero ações", ...);
});
describe("planejarRequisitos", () => {
  it("texto novo vira criar; igual não gera ação", ...);
  it("retirado sem tarefa vira excluir", ...);                   // texto em criadosPeloScript, tarefas 0
  it("retirado com tarefa vira manter_ligado", ...);             // tarefas 2
  it("requisito à mão (fora de criadosPeloScript) fica", ...);
});
describe("dividirMarkdown", () => {
  it("cabe: um item com o título original", ...);
  it("não cabe: partes <= limite, cortes em '## ', títulos 'parte N de M'", ...); // limite 100 nos testes
  it("seção maior que o limite é cortada em parágrafos", ...);
});
```

- [ ] **Step 2:** `npx jest test/documentacaoErp.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar `planejar.ts` com as assinaturas acima.
- [ ] **Step 4:** `npx jest test/documentacaoErp.test.ts` → PASS.
- [ ] **Step 5:** lint, format, commit `feat(modulos): planejamento da carga da documentação no ERP`.

### Task 2: Script (casca HTTP)

**Files:**
- Create: `source/scripts/documentacaoErp.ts`, `source/scripts/documentacaoErp/api.ts`
- Modify: `package.json` (`"documentacao:erp": "node dist/source/scripts/documentacaoErp.js"`)
- Test: `test/documentacaoErp.test.ts` (só `lerOpcoes`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `lerOpcoes(argv: string[], env: NodeJS.ProcessEnv): { api: string; email: string; senha: string; gravar: boolean }` — lança `Error` com mensagem clara se faltar `ERP_EMAIL`/`ERP_SENHA`, ou se `API_URL` casar `/erp\.konvexjr|konvexjr\.com\.br\/api/` com `--gravar` sem `--confirmar`. Conteúdo lido de `path.resolve(__dirname, "../../../docs/sistema/projeto-erp")`.

Rotas usadas (cabeçalho `access-token`):
- `POST /auth/login {email, senha}`; `GET /areas`; `GET /classes-projeto`.
- `GET /projetos` (achar "ERP Konvex" pelo nome); `POST /projetos {nome, descricao, dataInicio, dataFim, status, tipo: "interno", codigoArea, codigoClasse, codigoLider: <quem roda>}`; `PUT /projetos/:codigo` manda os campos obrigatórios junto (lição da 33c).
- `GET/PUT /projetos/:codigo/fases {fases, conhecidas}` (409 `CRONOGRAMA_MUDOU` = ler de novo e repetir uma vez).
- `GET/POST/DELETE /projetos/:codigo/requisitos[/:requisito]`; `POST` recebe `{tipo, textos: string[]}` (criar em lote por tipo). A contagem de tarefas por requisito: usar o que o `GET` devolver; se não vier, tratar como 0 só para requisitos que nenhuma tarefa do projeto lista em `requisitos`.
- `GET /tarefas?codigoProjeto=&arquivadas=incluir`; `POST /tarefas {codigoProjeto, titulo, descricao, dataInicio, dataFim, codigosResponsaveis: [eu], codigoFase, prontoQuando}`; concluir: `PATCH /tarefas/:codigo/status` até `concluida` (se cair em `analise`, mandar `concluida` de novo como gestão/aprovação) e `PATCH /tarefas/:codigo/conclusao {dataConclusao}` com a data real. Conferir os nomes exatos dos campos em `TarefaRoutes.ts` (`lerCronograma`) antes de codar.
- `GET /biblioteca?codigoProjeto=` (ou listar e filtrar por projeto); `POST /biblioteca`, `PUT /biblioteca/:codigo {titulo, conteudo, links, tags, sigilo, codigoProjeto}`.

Ordem: login → área e classe (erro claro se não achar "Inovação" ou a classe do `projeto.json`) → projeto → fases → requisitos → tarefas → Biblioteca. Saída: por tipo, linhas "criar / atualizar / excluir / manter (ligado a tarefa)" e o resumo; sem `--gravar` termina com "Nada gravado. Rode com --gravar."

- [ ] **Step 1:** testes de `lerOpcoes` (falta senha; produção com `--gravar` sem `--confirmar` recusa; produção sem `--gravar` aceita) → FAIL.
- [ ] **Step 2:** implementar `api.ts` (`chamar`, `exigir` como no `scripts/dados-ficticios.mjs`) e `documentacaoErp.ts`.
- [ ] **Step 3:** `npx jest test/documentacaoErp.test.ts` → PASS; `npm run build` sem erro.
- [ ] **Step 4:** commit `feat(modulos): script que carrega a documentação no ERP`.

### Task 3: Conteúdo

**Files:**
- Create: `docs/sistema/projeto-erp/projeto.json`, `fases.json`, `tarefas.json`, `requisitos.json`, `requisitos-antigos.json` (`[]`), `biblioteca.json`, `README.md` (como editar e rodar, curto)

Formatos:
- `projeto.json`: `{ nome: "ERP Konvex", area: "Inovação", classe: "<nome existente>", descricao, dataInicio: "2026-09-01", dataFim: "2027-03-31", status: "em_execucao" }`. Conferir o mês real da fase 1 no `git log --reverse` dos dois repos e ajustar `dataInicio`.
- `fases.json`: `[{ nome, entrega, cor }]` na ordem: Fundação (fases 1 a 4), Módulos (15 a 22), Áreas e tarefas (23 a 28), Gestão (29 a 35), Acabamento (29b, pente fino, documentação), Próximas (37, 30, 36).
- `tarefas.json`: `[{ titulo, fase, descricao, prontoQuando, inicio, conclusao | null }]`. Uma por sessão publicada (título "Sessão 27a: visibilidade de projetos"), `prontoQuando` = uma linha do que foi entregue, datas pela data do merge dos PRs (`git log --merges --format='%ad %s' --date=short` nos dois repos). Abertas: 37, 30, 36 (em espera, PRs em rascunho), Opcionais relevantes do `.konvex/acompanhamento.md` seção 3 (só os que a gestão entenderia; no máximo 10).
- `requisitos.json`: `[{ tipo: "RF"|"RNF"|"RN"|"AC", texto }]`; conferir os valores aceitos em `TIPOS_REQUISITO`. Texto começa pelo módulo ("Tarefas: ..."). Fonte: doc 06 seções 1 a 3 e `02_requisitos.md`. Cerca de 100, frases curtas, sem nomes de rota, tabela ou código (o PDF é para quem não lê código).
- `biblioteca.json`: `[{ titulo, arquivo, sigilo, link }]`; `arquivo` relativo à raiz do repo (`docs/GUIA_DE_USO.md`, `docs/sistema/06_documento_do_sistema.md`, `03_arquitetura.md`, `04_modelo_de_dados.md`, `05_revisao_arquitetura.md`, os dois ADRs num item só "Decisões de arquitetura"), `link` = URL do arquivo na `main` do GitHub. O script lê o arquivo e passa por `dividirMarkdown`.

- [ ] **Step 1:** escrever os arquivos; teste em `test/documentacaoErp.test.ts` que carrega os JSON e confere: tipos válidos, nenhum texto com "·", nenhum texto com `konvex-db`, `/docker/`, `.env`, `VPS`; fases das tarefas existem em `fases.json`; títulos únicos; `entrega` ≤ 300.
- [ ] **Step 2:** `npx jest test/documentacaoErp.test.ts` → PASS.
- [ ] **Step 3:** commit `docs(projetos): conteúdo do projeto ERP Konvex`.

### Task 4: Rodar na stack de dev e conferir

- [ ] **Step 1:** stack de dev (`KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 npm run dev:docker`, dados fictícios); `npm run build`.
- [ ] **Step 2:** `API_URL=http://localhost:5002 ERP_EMAIL=dev@konvexjr.com.br ERP_SENHA=konvex-dev npm run documentacao:erp` → lista só criações, "Nada gravado".
- [ ] **Step 3:** mesma linha com `-- --gravar` → sem erro.
- [ ] **Step 4:** de novo com `--gravar` → resumo `0` em tudo.
- [ ] **Step 5:** criar à mão no projeto um requisito e um item da Biblioteca; rodar de novo → continuam lá, resumo 0.
- [ ] **Step 6:** pela tela (Playwright no scratchpad ou screenshot): projeto aberto, cronograma com as 6 fases, PDF de requisitos sem "·", Biblioteca com os itens; o sininho de outra pessoa não ganhou aviso.
- [ ] **Step 7:** se algo mudar no script, commit `fix(modulos): ...`.

### Task 5: Fechamento
- [ ] `docs/PUBLICACAO.md`: seção "Documentação no ERP" (rodar da máquina do usuário com `API_URL=https://erp.konvexjr.com.br/api`, sem `--gravar` primeiro, depois `--gravar --confirmar`; nada na VPS).
- [ ] `docs/GUIA_DE_USO.md`: uma linha onde achar a documentação no ERP.
- [ ] Testes completos (`npm test`), lint, format; PR com `gh pr create --base main --body-file`.
