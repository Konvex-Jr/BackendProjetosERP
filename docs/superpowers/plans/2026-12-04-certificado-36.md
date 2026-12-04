# Certificado por projeto com assinatura eletrônica (sessão 36) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** lote de certificados ao concluir o projeto, assinado pelo presidente (senha) e pelo professor orientador (link + código por e-mail), baixado pela pessoa e validado numa página pública.

**Architecture:** back guarda lote e certificados congelados (migração 040 reescrita), regras em `useCases/certificados/`, e-mails diretos pelo `criarEnvioEmail()` fora da transação; front com cartão no perfil, tela do lote e duas telas públicas.

**Tech Stack:** Express + TypeScript + `pg`, bcrypt `compare`, `crypto` (randomBytes, sha256); React 18, `qrcode-generator` (lazy, só na impressão).

**Spec:** `docs/superpowers/specs/2026-12-04-certificado-36-design.md`

## Global Constraints
- Nunca "·" nos textos; design Konvex Jr; telas responsivas, claro e escuro.
- Commits em português (`projetos` no back, `ui` no front); lint e format antes.
- Erros com código: `CERTIFICADO_SEM_ORIENTADOR`, `SENHA_INCORRETA`, `LOTE_NAO_AGUARDA`, `LINK_INVALIDO`, `CODIGO_INVALIDO`, `CODIGO_EXPIRADO`, `CODIGO_RECENTE`, `NOME_CERTIFICADO_INVALIDO`, `EMAIL_ORIENTADOR_INVALIDO`.
- Token do link: 32 bytes base64url, só o hash no banco; código: 6 dígitos, só o hash, 10 min, 5 tentativas.
- Orçamento do pacote de entrada do front 85 KB: telas novas e QR por `lazy()`.

## Review Focus
- Presidente assina duas vezes ao mesmo tempo (dois cliques): só uma vira; a outra 409 `LOTE_NAO_AGUARDA` (lote travado `FOR UPDATE`).
- Professor com código certo depois de 5 erros: recusado até pedir outro.
- Projeto volta de Concluído com lote aguardando presidente: cancelado; concluir de novo cria outro (índice único parcial impede dois ativos).
- Link de lote já assinado ou reenviado (token antigo): 404.
- Pessoa vê só os certificados dela; validação pública não mostra lote não assinado.

---

### Task 1: banco e configuração
- 040 reescrita: `config_certificado (orientador_nome, orientador_email)`; `lotes_certificado` (projeto SET NULL + `projeto_nome`, `situacao` CHECK, presidente código/nome/em/ip, orientador nome/email/em/ip, `token_hash`, `token_expira`, `codigo_hash`, `codigo_expira`, `codigo_pedido_em`, `codigo_erros`, `criado_em`; índice único parcial por projeto onde situacao <> 'cancelado'); `certificados` (lote CASCADE, usuario SET NULL, cópias, `horas numeric(7,1)`, `destaques jsonb`, `validacao` UNIQUE, `hash`); avisos: coluna `lote_codigo` CASCADE e tipos `certificados_para_assinar`, `certificado_disponivel`.
- `SalvarConfigCertificado` com `{ orientadorNome, orientadorEmail }`; testes HTTP atualizados.
- Repositório `LoteCertificadoRepository` (memória e banco): `criar`, `buscar`, `buscarAtivoDoProjeto`, `listarAguardando`, `travar`, `salvar`, `buscarPorTokenHash`, `buscarCertificado`, `buscarPorValidacao`, `listarDoUsuario`, `congelar(lote, certificados[])`.
- `PeriodoAreaRepository.buscarPresidente(): Promise<string | null>` (código de quem tem período aberto com cargo de posição 1).

### Task 2: abrir e cancelar o lote ao mudar o status
- `domain/service/certificado.ts` segue (`montarCertificado`); `useCases/certificados/LotesCertificado.ts`: `aoMudarStatus(projetoAntes, projetoDepois)` chamado por `AlternarStatusProjeto` e `EditarProjeto`.
- Testes HTTP: concluir cria lote e aviso ao presidente; concluir geral não cria; reabrir cancela; concluir de novo cria outro; lote não duplica.

### Task 3: presidente assina
- `GET /certificados/lotes` (aguardando, só presidente), `GET /certificados/lotes/:codigo` (certificados ao vivo ou congelados), `POST .../assinar { senha }`, `POST .../reenviar`.
- Testes: não presidente 403; senha errada 400; sem orientador 400; assina congela, gera validação/hash, manda e-mail ao professor com o link; segunda assinatura 409; reenviar troca o token.

### Task 4: professor assina e pessoa baixa
- Rotas públicas `GET /assinatura/:token`, `POST /assinatura/:token/codigo`, `POST /assinatura/:token/assinar`; `GET /certificados`, `GET /certificados/:codigo`, `GET /validacao/:codigo`.
- Testes: link inválido 404; código manda e-mail; código antes de 60 s 400; 5 erros invalidam; certo assina, avisos e e-mails às pessoas; pessoa baixa só o dela; validação só assinado.
- Integração no banco: lote, congelar, horas decimais, ex-membro, índice único.

### Task 5: front
- Serviço `certificados.js`; aba Certificado (nome e e-mail do professor); cartão Certificados (situação, PDF, Para assinar); telas `CertificadoLote.jsx`, `AssinarCertificados.jsx`, `ValidarCertificado.jsx` (lazy; as duas públicas fora do Layout); impressão com assinaturas, código e QR; sininho com os dois tipos novos.
- Testes de `src/lib/certificado.js`; e2e `certificado-36.mjs` com o fluxo inteiro (código lido de `.emails-dev/emails.jsonl`).

### Task 6: fechamento
- Guia, doc 06, swagger, PUBLICACAO; revisão final; PRs atualizados.
