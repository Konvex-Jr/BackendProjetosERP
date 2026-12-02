# Google Agenda integrado (sessão 34b): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada pessoa conecta a conta Google `@konvexjr.com.br`; a Agenda do ERP mostra os eventos do Google; reunião do ERP vira evento no Google de quem criou; o "Link da agenda" do perfil sai.

**Architecture:** uma porta `GoogleAgendaInterface` (real por `fetch`, simulada em memória) entregue pela factory, como o envio de e-mail. A chave de cada pessoa fica cifrada em `google_contas`. Leitura sempre com a chave de quem olha, numa rota à parte (`GET /agenda/google`). Gravação depois de salvar a reunião, fora da transação, sem falhar a operação do ERP.

**Tech Stack:** Express + TypeScript + `pg`, `fetch` e `crypto` do Node 20 (sem dependência nova); React 18 + Vite.

**Spec:** `docs/superpowers/specs/2026-12-02-google-agenda-34b-design.md` (ler inteira, em especial 5.10 e 5.11).

## Global Constraints

- Sem dependência nova no backend nem no frontend.
- Nenhuma chave do Google (refresh, acesso, `client_secret`, `code`) em log, resposta da API ou mensagem de erro.
- Falha ou lentidão do Google nunca falha `POST/PUT/DELETE /reunioes` nem `GET /agenda`. Tempo-limite: gravação 5 s no total, leitura 8 s.
- O ERP nunca mostra mais do que o Google devolveu: evento sem `summary` = `titulo: null` (tela escreve "Ocupado").
- Conta conectada = e-mail verificado, do domínio de `EMAIL_DOMINIO`, **igual ao e-mail de login**.
- Recurso desligado sem `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_RETORNO_URL`, `GOOGLE_CHAVE_TOKENS`. `GOOGLE_SIMULADO=1` é ignorada com `NODE_ENV=production`.
- Pacote de entrada do front: 84,5 de 85 KB. Código novo só em arquivos importados por telas `lazy()` (`Perfil`, `Agenda`); nada novo em `Layout`, `api.js`, `FormModal`.
- Textos das telas sem "·". Halo, claro e escuro, 375 px. Erros 400 dizem o campo; nunca 500 por entrada inválida.
- Commits: Conventional Commits em português, escopo `infra`, `pessoas` ou `ui`; antes de cada commit `npm run lint && npm run format:check` (sem pipe).
- Repositório novo = interface + memória + banco + método nas duas factories.

## Review Focus

1. Troca de conta na mesma aba: eventos do Google de A não podem aparecer para B (memória de tela com quem olha na chave; limpar em `aoTrocarPessoa`).
2. `GET /google/retorno` chamado duas vezes com o mesmo `state`, ou com `state` de outra pessoa: segunda vez = `expirado`, nunca grava.
3. Consentimento em que a pessoa escolhe outra conta Google do domínio: `outra_conta`, nada gravado.
4. Reunião que cruza a meia-noite e evento de dia inteiro de vários dias: dias certos no fuso de São Paulo.
5. Google devolvendo `invalid_grant` no meio de uma leitura ou gravação: vira `reconectar`, marca `precisa_reconectar`, operação do ERP segue.

Cada linha tem teste na tarefa dona (B4: 2 e 3; B3/B5: 4; B5/B6: 5; F3: 1).

---

## Estrutura de arquivos

Backend (criar):
- `migrations/038_google_agenda.sql`
- `source/shared/seguranca/cifra.ts`
- `source/domain/interfaces/GoogleAgendaInterface.ts`, `GoogleContaRepositoryInterface.ts`
- `source/infra/google/GoogleAgendaReal.ts`, `GoogleAgendaSimulada.ts`, `criarGoogleAgenda.ts`, `eventoGoogle.ts`
- `source/infra/repository/memory/GoogleContaRepositoryMemory.ts`, `database/GoogleContaRepositoryDatabase.ts`
- `source/useCases/google/GerirGoogle.ts`, `source/useCases/google/acessoGoogle.ts`
- `source/infra/http/routes/GoogleRoutes.ts`, `source/infra/http/RespostaRedirecionamento.ts`

Backend (alterar): `Reuniao.ts`, repositórios de reunião, `GerirAgenda.ts`, `AgendaRoutes.ts`, `ExpressHttp.ts`, factories, `Router.ts`, `Usuario.ts`, `dadosPessoa.ts`, `UsuarioRoutes.ts`, repositório e carregador de usuário, `InativarUsuario.ts`, `AlterarStatusPessoa.ts`, `swagger.ts`, `mensagensDeErro.ts`, `scripts/dados-ficticios.mjs`, os dois compose, `docs/PUBLICACAO.md`, `docs/GUIA_DE_USO.md`.

Frontend (criar): `src/services/google.js`, `src/lib/google.js`, `src/components/CartaoGoogle.jsx`, `test/google.test.js`, `e2e/google-34b.mjs`.
Frontend (alterar): `Perfil.jsx`, `CompletarPerfil.jsx`, `linksPerfil.js`, `cadastroPessoa.js`, `Agenda.jsx`, `lib/agenda.js`, `services/agenda.js`, `memoriasDaAba.js`, CSS, testes e e2e que citam `calendarioUrl`.

---

### Task B1: migração 038 e saída do link da agenda (backend)

**Files:** criar `migrations/038_google_agenda.sql`, `test/integracao/migracao038.int.ts`; alterar `Usuario.ts`, `dadosPessoa.ts`, `UsuarioRoutes.ts`, `UsuarioRepositoryDatabase.ts`, `carregadores.ts`, `swagger.ts`, `scripts/dados-ficticios.mjs`, testes que usam `calendarioUrl`.

**Produces:** tabelas `google_contas(usuario_codigo PK FK CASCADE, email, refresh_token TEXT, conectado_em TIMESTAMPTZ DEFAULT now(), precisa_reconectar BOOLEAN DEFAULT false)`, `google_estados(estado TEXT PK, usuario_codigo FK CASCADE, criado_em TIMESTAMPTZ DEFAULT now())`, coluna `reunioes.google_estado VARCHAR(10) NOT NULL DEFAULT 'nunca' CHECK (IN ('nunca','em_dia','pendente'))`; `usuarios.calendario_url` apagada. Migração idempotente (`IF NOT EXISTS`, `DROP COLUMN IF EXISTS`).

- [ ] Teste de integração `migracao038.int.ts` (molde: `migracao037.int.ts`): migra até a 037, grava pessoa com `calendario_url` e uma reunião; aplica a 038; espera coluna `calendario_url` inexistente, `google_estado = 'nunca'` na reunião, as duas tabelas criadas, rodar a 038 de novo sem erro. Não usar repositórios atuais antes de migrar até o fim.
- [ ] Rodar: `DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5434/konvex_teste npx jest --runInBand --testMatch '**/test/integracao/migracao038.int.ts'` → falha.
- [ ] Escrever a migração.
- [ ] Tirar `calendarioUrl` da entidade, de `pendenciasPerfil`, da leitura do corpo (ignorado sem erro), do SQL, do Swagger e dos dados fictícios. Teste em `ingressoPendencias.test.ts`: pessoa sem link da agenda e com o resto completo tem `pendencias` vazia; `PUT /auth/perfil` com `calendarioUrl` no corpo responde 200 e a resposta não tem o campo.
- [ ] `npm test` e a integração inteira (`npm run test:integracao`, também com `TZ=America/Sao_Paulo`) → verdes.
- [ ] Commit: `db(pessoas): migração 038 e saída do link da agenda`.

### Task B2: cifra e repositório das contas Google

**Files:** criar `source/shared/seguranca/cifra.ts`, `GoogleContaRepositoryInterface.ts`, as duas implementações, `test/cifra.test.ts`, `test/googleContaRepository.test.ts`, `test/integracao/googleContas.int.ts`; alterar factories e `RepositoryFactoryInterface.ts`.

**Produces:**
```ts
// cifra.ts — AES-256-GCM, saída "v1.<iv b64>.<tag b64>.<dados b64>"
export function cifrar(texto: string, chaveBase64: string): string;
export function decifrar(cifrado: string, chaveBase64: string): string; // lança Error se adulterado ou chave errada
export function chaveValida(chaveBase64: string | undefined): boolean; // 32 bytes

export interface GoogleConta { usuarioCodigo: string; email: string; refreshToken: string /* já cifrado */; conectadoEm: Date; precisaReconectar: boolean }
export default interface GoogleContaRepositoryInterface {
    buscar(usuarioCodigo: string): Promise<GoogleConta | null>;
    salvar(conta: Omit<GoogleConta, "conectadoEm" | "precisaReconectar">): Promise<void>; // upsert, zera precisa_reconectar
    marcarReconectar(usuarioCodigo: string): Promise<void>;
    apagar(usuarioCodigo: string): Promise<GoogleConta | null>; // devolve a apagada (para revogar depois)
    criarEstado(estado: string, usuarioCodigo: string): Promise<void>; // apaga os com mais de 10 min
    consumirEstado(estado: string): Promise<string | null>; // usuarioCodigo; uso único; null se não existe ou > 10 min
}
// factory: criarGoogleContaRepository()
```

- [ ] `cifra.test.ts`: ida e volta; dois `cifrar` do mesmo texto diferem; trocar um caractere do cifrado lança; chave errada lança; `chaveValida` falso para vazio e para 16 bytes.
- [ ] `googleContaRepository.test.ts` (memória) e `googleContas.int.ts` (banco), mesmos casos: salvar duas vezes mantém uma linha e zera `precisaReconectar`; `consumirEstado` devolve o código uma vez e `null` na segunda; estado com `criado_em` de 11 minutos atrás devolve `null`; excluir o usuário apaga a conta (só banco).
- [ ] Implementar; `npm test` e a integração → verdes.
- [ ] Commit: `feat(infra): cifra e repositório das contas Google`.

### Task B3: porta do Google (real e simulada) e conversão de eventos

**Files:** criar `GoogleAgendaInterface.ts`, `infra/google/{GoogleAgendaReal,GoogleAgendaSimulada,criarGoogleAgenda,eventoGoogle}.ts`, `test/eventoGoogle.test.ts`, `test/googleAgendaReal.test.ts`; alterar factories.

**Produces:**
```ts
export type FalhaGoogle = "reconectar" | "sem_acesso" | "falhou";
export class ErroGoogle extends Error { constructor(readonly tipo: FalhaGoogle) }
export interface EventoGoogleBruto { /* campos usados de events#resource: id, status, summary, start, end, transparency, htmlLink, attendees, extendedProperties */ }
export interface DadosEvento { id: string; titulo: string; descricao: string; local: string; inicio: Date; fim: Date; convidados: string[]; erpReuniao: string }
export default interface GoogleAgendaInterface {
    readonly disponivel: boolean;
    urlConsentimento(estado: string, emailSugerido: string): string;
    trocarCodigo(code: string): Promise<{ email: string; emailVerificado: boolean; dominio: string; refreshToken: string | null; escopos: string[] }>;
    renovar(refreshToken: string): Promise<{ accessToken: string; expiraEm: Date }>;
    revogar(refreshToken: string): Promise<void>; // nunca lança
    listar(accessToken: string, agenda: string, de: Date, ate: Date, limiteMs: number): Promise<{ eventos: EventoGoogleBruto[]; cortado: boolean }>;
    gravar(accessToken: string, evento: DadosEvento, avisar: boolean, limiteMs: number): Promise<void>; // insert; 409 → patch com status confirmed, mantendo responseStatus de quem já estava
    excluir(accessToken: string, id: string, limiteMs: number): Promise<void>; // 404 e 410 = sucesso
}
// eventoGoogle.ts (funções puras)
export const ESCOPO_AGENDA = "https://www.googleapis.com/auth/calendar.events";
export function idDoEvento(codigoReuniao: string): string; // uuid sem hifens, minúsculo
export function itensDoGoogle(eventos: EventoGoogleBruto[], de: string, ate: string, opcoes: { propria: boolean }):
    { tipo: "google"; id: string | null; titulo: string | null; data: string; hora: string | null; duracaoMinutos: number | null; diaInteiro: boolean; link: string | null }[];
export function falhaDoGoogle(status: number, corpo: unknown, contexto: "propria" | "terceiro" | "gravacao"): FalhaGoogle;
// factory: criarGoogleAgenda(): GoogleAgendaInterface (memória: sempre a simulada, exposta em factory.googleAgenda)
// criarGoogleAgenda.ts: lê o ambiente; faltando variável → objeto com disponivel=false cujos métodos lançam ErroGoogle("falhou")
```

Simulada (`GoogleAgendaSimulada`): `disponivel = true`; `urlConsentimento` devolve `${GOOGLE_RETORNO_URL || "http://localhost/google/retorno"}?state=<estado>&code=sim:<emailSugerido>`; `trocarCodigo("sim:<email>")` devolve esse e-mail verificado, com refresh `refresh:<email>` e o escopo da agenda (códigos especiais `sim-sem-refresh`, `sim-sem-escopo` para os testes); guarda eventos por e-mail em memória; campos públicos para os testes programarem: `eventosDe(email)`, `compartilhamento: Map<dono, "detalhes" | "ocupado" | "nada">` (padrão `ocupado`), `proximaFalha?: FalhaGoogle`, `atrasoMs`. Em modo `GOOGLE_SIMULADO=1` cada conta nova nasce com dois eventos de exemplo na semana atual (um com título, um particular sem título).

- [ ] `eventoGoogle.test.ts`:
  - `idDoEvento("3F2504E0-4F89-41D3-9A0C-0305E82C3301") === "3f2504e04f8941d39a0c0305e82c3301"`.
  - evento `dateTime` 2026-12-10T23:30-03:00 a 00:30 do dia 11 → um item em `2026-12-10`, `hora "23:30"`, `duracaoMinutos 60`.
  - dia inteiro `start.date 2026-12-10`, `end.date 2026-12-13` (fim exclusivo), período 11 a 20 → itens em 11 e 12, `diaInteiro true`, `hora null`.
  - `status: "cancelled"` fica fora; com `extendedProperties.private.erpReuniao` fica fora.
  - `transparency: "transparent"`: fica com `propria: true`, sai com `propria: false`; sem o campo, fica.
  - sem `summary` → `titulo: null`; `link` só com `propria: true`.
  - `falhaDoGoogle`: 401 → `reconectar`; 403 `rateLimitExceeded` → `falhou`; 403 `insufficientPermissions` → `reconectar`; 403 `forbidden` em `terceiro` → `sem_acesso`, em `propria` e `gravacao` → `falhou`; 404 em `terceiro` → `sem_acesso`; 500 → `falhou`.
- [ ] `googleAgendaReal.test.ts` com `fetch` substituído (`jest.spyOn(globalThis, "fetch")`): `urlConsentimento` contém `access_type=offline`, `prompt=consent`, `hd=`, `login_hint=`, `state=`, os três escopos e o `redirect_uri` do ambiente; `renovar` com resposta `{"error":"invalid_grant"}` lança `ErroGoogle("reconectar")`; `listar` segue `nextPageToken` e devolve `cortado: true` ao passar de 1000; `gravar` com 409 faz `PATCH` com `status: "confirmed"`; `excluir` com 410 não lança; resposta que demora mais que `limiteMs` lança `ErroGoogle("falhou")`; nenhuma mensagem de erro contém o token usado.
- [ ] Implementar (real: `AbortSignal.timeout`, `sendUpdates=all|none`, `timeZone=America/Sao_Paulo`, `singleEvents=true`, `orderBy=startTime`, `maxResults=250`; o `id_token` é lido sem validar assinatura, conferindo `aud`).
- [ ] `npm test` → verde. Commit: `feat(infra): porta do Google Agenda, real e simulada`.

### Task B4: conexão (`GerirGoogle`, rotas `/google`)

**Files:** criar `useCases/google/GerirGoogle.ts`, `useCases/google/acessoGoogle.ts`, `routes/GoogleRoutes.ts`, `http/RespostaRedirecionamento.ts`, `test/http/google.http.test.ts`; alterar `ExpressHttp.ts` (redireciona 302 com `Cache-Control: no-store`), `Router.ts`, `mensagensDeErro.ts`, `swagger.ts`, `InativarUsuario.ts`, `AlterarStatusPessoa.ts`, `dadosPessoa.ts`/`EditarUsuario` (troca de e-mail).

**Consumes:** B2, B3.

**Produces:**
```ts
// acessoGoogle.ts — chave de acesso em memória por pessoa
export type SituacaoGoogle = "indisponivel" | "desconectado" | "reconectar" | "ok";
export async function acessoDe(factory, usuarioCodigo: string): Promise<{ situacao: SituacaoGoogle; accessToken?: string; email?: string }>;
// invalid_grant → marcarReconectar + "reconectar". Cache por pessoa até 60 s antes de vencer; esquecerAcesso(usuarioCodigo).
export async function removerContaGoogle(factory, usuarioCodigo: string): Promise<() => Promise<void>>;
// apaga a linha (dentro da transação de quem chama) e devolve a função que revoga, para chamar depois do COMMIT.

// GerirGoogle
situacao(usuario): Promise<{ disponivel: boolean; conectado: boolean; email: string | null; precisaReconectar: boolean }>;
conectar(usuario): Promise<{ url: string }>;            // 409 GOOGLE_INDISPONIVEL se desligado
retorno(query: { code?: string; state?: string; error?: string }): Promise<string>; // devolve a URL de volta: `${APP_URL}/#/perfil?google=<ok|cancelado|outra_conta|fora_do_dominio|sem_permissao|expirado|falhou>`
desconectar(usuario): Promise<void>;
```
Rotas: `GET /google/situacao`, `POST /google/conectar`, `DELETE /google/conexao` (logadas); `GET /google/retorno` pública, responde `RespostaRedirecionamento`. Ordem das conferências do `retorno`: `error` → `cancelado`; estado ausente ou não consumível → `expirado`; troca falha → `falhou`; e-mail não verificado ou domínio diferente do de `EMAIL_DOMINIO` → `fora_do_dominio`; e-mail diferente (sem diferenciar maiúsculas) do login da pessoa do estado → `outra_conta`; sem `refreshToken` ou sem `ESCOPO_AGENDA` → `sem_permissao`; senão salva cifrado → `ok`. Quando recusa depois da troca, revoga o refresh recebido.

- [ ] `google.http.test.ts` (servidor de `test/http/servidorTeste.ts`, Google simulado da factory em memória, `GOOGLE_CHAVE_TOKENS` de teste):
  - situação inicial `{ disponivel: true, conectado: false, email: null, precisaReconectar: false }`.
  - `POST /google/conectar` devolve `url`; seguir o `state` com `code=sim:<login>` → 302 para `...#/perfil?google=ok`; situação `conectado: true`, `email` do login; no repositório o `refreshToken` não contém `refresh:` (está cifrado).
  - mesmo `state` de novo → `google=expirado` e a conta não muda (Review Focus 2).
  - `code=sim:outra@<domínio>` → `outra_conta`, nada gravado (Review Focus 3); `sim:x@gmail.com` → `fora_do_dominio`; `sim-sem-refresh` e `sim-sem-escopo` → `sem_permissao`; `error=access_denied` → `cancelado`; sem `state` → `expirado`.
  - `/google/retorno` sem login não dá 401 (é pública); `/google/situacao` sem login dá 401.
  - `DELETE /google/conexao` → 204, situação desconectada, simulada registrou a revogação; desconectar sem conta → 204.
  - inativar a pessoa (`PATCH` de status e `DELETE /usuarios/:codigo`) apaga a conta; trocar o e-mail de login apaga a conta.
  - factory com Google indisponível: situação `disponivel: false`; `POST /google/conectar` → 409 `GOOGLE_INDISPONIVEL`.
  - a URL do 302 nunca contém `code`, token nem mensagem técnica.
- [ ] Implementar; `npm test` → verde.
- [ ] Commit: `feat(pessoas): conectar e desconectar a conta Google`.

### Task B5: leitura (`GET /agenda/google`)

**Files:** alterar `GerirAgenda.ts`, `AgendaRoutes.ts`, `swagger.ts`; criar `test/http/agendaGoogle.http.test.ts`.

**Consumes:** `acessoDe`, `itensDoGoogle`, `GoogleAgendaInterface.listar`.

**Produces:** `GerirAgenda.google(usuario, de, ate, codigoPessoa?)` → `{ situacao: "indisponivel" | "desconectado" | "reconectar" | "sem_acesso" | "falhou" | "ok"; itens: Item[]; cortado: boolean }`. Mesma validação de período e de permissão do `agenda()` (extrair o trecho comum para um método privado, sem mudar o comportamento atual). Agenda própria: `"primary"`; de outra pessoa: e-mail de login dela, com a chave de **quem olha**. Sempre responde 200 quando período e permissão valem; falha do Google vai em `situacao` com `itens: []`.

- [ ] Testes:
  - sem conectar → `desconectado`; Google desligado → `indisponivel`.
  - própria agenda: vê título e `link` dos eventos da simulada; evento marcado `erpReuniao` não vem.
  - gestora conectada olhando a Bia com compartilhamento `ocupado` → itens com `titulo: null`, `link: null`; com `detalhes` → título; com `nada` → `sem_acesso`.
  - a Bia **não** conectada e a gestora conectada: funciona igual.
  - membro pedindo `pessoa` de outro → 403 (mesma mensagem do `GET /agenda`); período de 63 dias → 400 `AGENDA_PERIODO_INVALIDO`.
  - `proximaFalha = "reconectar"` → `situacao: "reconectar"` e a conta fica com `precisaReconectar` (Review Focus 5); `"falhou"` → `falhou`.
  - `atrasoMs` acima de 8 s (relógio falso) → `falhou`, resposta 200.
- [ ] Implementar; `npm test` → verde. Commit: `feat(infra): eventos do Google na agenda`.

### Task B6: gravação das reuniões no Google

**Files:** alterar `Reuniao.ts` (`googleEstado: "nunca" | "em_dia" | "pendente"`, padrão `nunca`), `ReuniaoRepositoryInterface.ts` e as duas implementações (`definirGoogleEstado(codigo, estado)`; ler e gravar a coluna), `GerirAgenda.ts`, `AgendaRoutes.ts`, `swagger.ts`; criar `test/http/reunioesGoogle.http.test.ts`; ajustar `test/http/agenda.test.ts` (DELETE agora 200).

**Produces:** resposta de reunião ganha `google: "gravada" | "falhou" | "sem_conexao" | "indisponivel" | "nao_gravada"` e `googleEstado`. `DELETE /reunioes/:codigo` → 200 `{ google: "excluida" | "falhou" | "sem_conexao" | "nao_gravada" | "indisponivel" }`. Nova `POST /reunioes/:codigo/google` (quem pode alterar) → reunião com `google`. Regras (spec 5.6 e 5.10, itens 1 a 7): a chave é sempre a de **quem criou**; criar grava se quem criou está conectado; editar e excluir só chamam o Google se o estado é `em_dia` ou `pendente`; falha em edição → `pendente`; `avisar` (convites) verdadeiro ao criar, excluir e quando mudam data, hora, duração, local ou participantes; evento = `idDoEvento(codigo)`, fim = início + duração, convidados = e-mails dos participantes menos o de quem criou, `erpReuniao = codigo`. Ficha (`GET`) devolve `google` calculado sem chamar o Google: `gravada` se `em_dia`, `falhou` se `pendente`, senão `sem_conexao`/`indisponivel`/`nao_gravada` conforme a situação de quem criou.

- [ ] Testes:
  - criadora conectada cria → `google: "gravada"`, `googleEstado: "em_dia"`; a simulada tem o evento com id sem hifens, convidados certos, início e fim certos para reunião 23:30 de 60 min (Review Focus 4) e `avisar` verdadeiro.
  - criador sem conexão → `sem_conexao`, `nunca`; depois conecta e edita o título → continua `nunca`, simulada sem evento; `POST /reunioes/:codigo/google` → `gravada`.
  - editar só a descrição → `avisar` falso; mudar a hora → verdadeiro.
  - gestão edita reunião da Bia → evento alterado na agenda da Bia, não na da gestora.
  - `proximaFalha = "falhou"` na criação → 201/200 com `google: "falhou"` e a reunião existe; na edição de uma `em_dia` → `pendente`; novo `POST .../google` → `em_dia`.
  - `proximaFalha = "reconectar"` na edição → reunião salva, `google: "falhou"`, conta com `precisaReconectar` (Review Focus 5).
  - criadora desconecta e edita uma `em_dia` → `sem_conexao`, estado inalterado.
  - excluir `em_dia` → 200 `excluida`, evento some; com falha → 200 `falhou` e a reunião saiu do ERP; excluir `nunca` → `nao_gravada`, Google não chamado.
  - `POST /reunioes/:codigo/google` por quem não pode alterar → 403; por quem não vê → 404.
  - gravação com `atrasoMs` acima de 5 s → `falhou`, resposta em menos de 6 s de relógio falso.
  - integração (`test/integracao`): `google_estado` vai e volta pelo repositório em banco.
- [ ] Implementar; `npm test` e integração → verdes. Commit: `feat(infra): reunião do ERP vira evento no Google Agenda`.

### Task B7: ambiente, compose e documentação (backend)

**Files:** `deploy/docker-compose.prod.yml`, `docker-compose.dev.yml`, `.env.example` (se existir), `docs/PUBLICACAO.md`, `docs/GUIA_DE_USO.md`, `docs/sistema/06_documento_do_sistema.md` (onde cita o link da agenda), `README.md` (variáveis).

- [ ] Compose de produção repassa `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CHAVE_TOKENS` (padrão vazio) e `GOOGLE_RETORNO_URL: https://${DOMINIO:-erp.konvexjr.com.br}/api/google/retorno`. Compose de dev: `GOOGLE_SIMULADO: ${GOOGLE_SIMULADO:-1}`, `GOOGLE_RETORNO_URL: http://localhost:${KONVEX_API_PORTA:-5001}/google/retorno`, chave de dev fixa, e repassa `GOOGLE_CLIENT_ID`/`SECRET` se definidos (para o teste real local).
- [ ] `docs/PUBLICACAO.md`, seção "Publicação da sessão 34b": backup do banco e anexos; `diff` e cópia do compose com `.bak`; gerar a chave com `openssl rand -base64 32`; blocos prontos para acrescentar as três variáveis ao `.env`; `docker compose config`; deploy dos dois; `Migração aplicada: 038_google_agenda.sql`; `curl` de `/api/google/situacao` = 401 e de `/api/google/retorno` = 302; teste real (conectar, ver eventos, criar reunião, conferir compartilhamento "só livre/ocupado" da spec 5.9); voltar = restaurar o `pg_dump`. Aviso: a 038 apaga os links de agenda dos perfis; sem as variáveis o sistema funciona e o cartão não aparece.
- [ ] Guia de uso: Meu perfil (cartão Google Agenda, o que o ERP lê e grava, como desconectar), Agenda (itens do Google, "Ocupado"), reuniões (convites, botão "Gravar no Google Agenda"); tirar o "Link da agenda".
- [ ] Subir a stack de dev (`KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`) e conferir `curl -s localhost:5002/google/situacao` = 401 e o log com `038`.
- [ ] Commit: `docs(infra): Google Agenda no guia e na publicação` (compose no mesmo commit com tipo `build` separado se preferir).

---

### Task F1: sai o "Link da agenda" (frontend)

**Files:** `src/pages/CompletarPerfil.jsx`, `src/pages/Perfil.jsx`, `src/lib/linksPerfil.js`, `src/lib/cadastroPessoa.js`, `src/components/LogosMarcas.jsx` (logo do Google Agenda fica: o cartão novo usa), `test/cadastroPessoa.test.js`, `test/linksPerfil.test.js`, `e2e/perfil.mjs`, `e2e/perfil-obrigatorio.mjs`.

- [ ] Ajustar os testes: `linksPerfil` devolve só LinkedIn e GitHub mesmo com `calendarioUrl` no objeto; corpos de `cadastroPessoa` não levam `calendarioUrl`; a lista de pendências não tem a chave.
- [ ] `npm test` → falha; remover campo, ajuda (`AJUDA_AGENDA`), rótulos e validações; `npm test` → verde.
- [ ] Commit: `refactor(pessoas): link da agenda sai do perfil`.

### Task F2: cartão "Google Agenda" no Meu perfil

**Files:** criar `src/services/google.js`, `src/lib/google.js`, `src/components/CartaoGoogle.jsx`, `test/google.test.js`; alterar `Perfil.jsx`, CSS (`components.css`, `responsive.css`).

**Produces:**
```js
// services/google.js
export const google = { situacao(), conectar() /* { url } */, desconectar() }
// lib/google.js (puro)
export function textoDoRetorno(motivo) // { tipo: 'sucesso' | 'aviso' | 'erro', texto } ou null para motivo desconhecido
export function estadoDoCartao(s)      // 'oculto' | 'desconectado' | 'conectado' | 'reconectar'
export function textoSituacaoAgenda(situacao, vendoOutraPessoa) // '' para ok; frases da spec 5.7
export function textoGoogleDaReuniao(google) // frase do toast depois de salvar/excluir; '' quando nada a dizer
```
Textos fixos: `ok` "Google Agenda conectado."; `cancelado` "Conexão cancelada."; `outra_conta` "Use a mesma conta do seu login no sistema."; `fora_do_dominio` "Só contas da Konvex podem conectar."; `sem_permissao` "Marque a permissão da agenda na tela do Google e tente de novo."; `expirado` "O pedido expirou. Tente conectar de novo."; `falhou` "Não foi possível conectar ao Google. Tente de novo."

Cartão (só no próprio perfil, só se `disponivel`): desconectado = "Conectar" (`window.location.assign(url)`); conectado = e-mail + "Desconectar" com `alerts.confirm` ("Os eventos já criados continuam no Google Agenda."); reconectar = aviso + "Conectar de novo". Ao montar o Perfil com `?google=` na URL do hash: toast pelo `textoDoRetorno` e `navigate('/perfil', { replace: true })`. Situação por `useCarregar` com chave `google:situacao:<me>`.

- [ ] `test/google.test.js`: cada motivo → texto acima; motivo desconhecido → `null`; `estadoDoCartao` para `{disponivel:false}` → `oculto`, `{disponivel:true, conectado:false}` → `desconectado`, `precisaReconectar` → `reconectar`.
- [ ] Implementar; `npm test`, `npm run build && npm run orcamento` (entrada ≤ 85 KB) → ok.
- [ ] Commit: `feat(pessoas): conectar o Google Agenda pelo perfil`.

### Task F3: eventos do Google na Agenda

**Files:** `src/pages/Agenda.jsx`, `src/lib/agenda.js`, `src/services/agenda.js` (`google(de, ate, pessoa)`), `src/lib/memoriasDaAba.js` (se a chave nova precisar), CSS, `test/agenda.test.js`.

**Produces:** `juntarItens(itensErp, itensGoogle)` (ordena por data e hora; dia inteiro primeiro), `rotuloItem` e `classeItem` para `tipo: 'google'` (`"Ocupado"` quando `titulo` é null; classe `ag-google`; dia inteiro sem hora).

- [ ] Testes: `rotuloItem({tipo:'google', titulo:null, hora:'10:00'}) === '10:00 Ocupado'`; dia inteiro com título → só o título; `juntarItens` intercala e põe dia inteiro antes das horas do mesmo dia; `classeItem` → `ag-google`.
- [ ] Na tela: segunda carga `useCarregar(() => agenda.google(...), [de, ate, pessoa], { chave: \`agenda-google:${me}:${de}:${ate}:${pessoa}\` })` (Review Focus 1: `me` na chave); a grade aparece com os itens do ERP sem esperar; legenda "Google"; item próprio com `link` abre em outra aba (`rel="noopener noreferrer"`); "Ocupado" sem clique; linha de situação pelo `textoSituacaoAgenda` (`reconectar` e `desconectado` com link para `/perfil`); `cortado` → "Há mais compromissos no Google do que os mostrados aqui."
- [ ] `npm test`, lint, build e orçamento → ok. Commit: `feat(ui): compromissos do Google na agenda`.

### Task F4: reunião e Google

**Files:** `src/pages/Agenda.jsx`, `src/services/agenda.js` (`gravarNoGoogle(codigo)`), `src/lib/google.js`.

- [ ] Teste de `textoGoogleDaReuniao`: `gravada` → "" (o toast normal de salvo basta); `falhou` → "A reunião foi salva, mas não foi possível gravar no Google Agenda."; exclusão com `falhou` → "A reunião foi excluída, mas o evento pode ter ficado no Google Agenda."; `sem_conexao`, `nao_gravada`, `indisponivel` → "".
- [ ] Ficha da reunião: `googleEstado === 'em_dia'` → selo "No Google Agenda"; quem pode alterar e (`pendente`, ou `nunca` com a criadora conectada) → botão "Gravar no Google Agenda" (chama `gravarNoGoogle`, recarrega a ficha); o botão antigo "Criar no Google Agenda" (link) só quando `google` é `sem_conexao` ou `indisponivel`. Depois de criar, editar e excluir: `alerts.toastWarning` com o texto quando houver. `agenda.excluir` agora devolve corpo.
- [ ] `npm test`, lint → ok. Commit: `feat(ui): reunião gravada no Google Agenda`.

### Task F5: ponta a ponta e levantamento

**Files:** criar `e2e/google-34b.mjs`; ajustar e2e que preenchem "Link da agenda".

- [ ] API de dev reconstruída com `GOOGLE_SIMULADO=1` (B7), dados fictícios, Vite em `--port 4173 --strictPort`, `API_URL=http://localhost:5002 APP_URL=http://localhost:4173`.
- [ ] `google-34b.mjs`, tudo pela tela, com `parabensJaVisto()`: (1) Bia abre Meu perfil, clica Conectar, volta com o toast "Google Agenda conectado." e o cartão mostra o e-mail; (2) Agenda da Bia mostra os dois eventos de exemplo, um deles "Ocupado"; (3) Bia cria reunião com o Caio e a ficha mostra "No Google Agenda"; a reunião não aparece duplicada como item do Google; (4) Sair, entra a diretora na mesma aba: a Agenda dela não mostra os eventos da Bia; sem conectar, olhando a Bia, vê a linha "Conecte seu Google Agenda..."; (5) diretora conecta e, olhando a Bia, vê só "Ocupado"; (6) Bia desconecta com confirmação e o cartão volta a "Conectar"; (7) 375 px no tema escuro: cartão e agenda sem rolagem lateral; (8) "Complete seu perfil" da Paula não tem "Link da agenda".
- [ ] Levantamento `npm run e2e` (52 telas, 4 papéis) sem problema; `perfil.mjs`, `perfil-obrigatorio.mjs`, `agenda-28b.mjs` verdes.
- [ ] Commit: `test(ui): e2e do Google Agenda`.

---

## Fechamento da sessão

Revisão final da branch (pedir ao revisor: troca de conta na mesma aba; "dá para fazer pela tela?"; chave em log ou resposta; contorno das regras pela API). PR por repositório. Atualizar `CLAUDE.md`, `.konvex/acompanhamento.md`, `.konvex/roteiro.md`.
