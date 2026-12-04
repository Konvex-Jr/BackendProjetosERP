# Sessão 36: certificado por projeto, com assinatura eletrônica (desenho)

Aprovado pelo usuário em 04/12/2026 ("faça", depois do fluxo enviado no chat). Substitui o primeiro desenho do mesmo dia (PDF gerado pela pessoa e assinado fora do sistema).

## Intenção
Encerrar um projeto gera os certificados de quem esteve na equipe. O presidente assina dentro do ERP, depois o professor orientador assina por um link recebido por e-mail, e só então cada pessoa baixa o próprio certificado. Qualquer pessoa de fora (faculdade) confere o certificado numa página pública de validação.

## Decisões do usuário (04/12)
- O certificado só fica disponível depois das assinaturas; a pessoa baixa no ERP.
- Ao concluir o projeto, chega um **e-mail ao presidente** para assinar.
- Depois do presidente, assina o **professor orientador** (sempre depois do presidente). O professor não tem e-mail `@konvexjr`.
- Assinatura dentro do sistema com validação: presidente confirma a senha; professor recebe link e código de uso único no e-mail; página pública de validação com código e QR.
- Carga horária = soma automática das `horas_estimadas` das tarefas concluídas em que a pessoa era responsável (tarefa sem horas conta 0, com aviso).

## Abordagens consideradas
1. **Assinatura eletrônica no ERP (escolhida):** registro de quem, quando e IP; professor autenticado pelo e-mail (link + código). Sem trabalho manual de arquivos. Vale como assinatura eletrônica (Lei 14.063/2020), não ICP-Brasil.
2. Assinatura gov.br fora e envio do PDF final por pessoa: validade ICP, mas um arquivo por pessoa a cada projeto.
3. Só o presidente no sistema e o professor fora: mistura os custos das duas.

## Fluxo
0. **Configurações → Certificado** (`config.estrutura`): nome e e-mail do professor orientador. O presidente é quem tem o cargo de posição 1 no momento (período aberto).
1. **Projeto vira Concluído** (`PATCH /projetos/:codigo/status` ou `PUT /projetos/:codigo`), não geral, sem lote em andamento: cria um **lote** `aguardando_presidente`; e-mail e aviso no sininho ao presidente. Sem presidente, o lote fica criado e espera.
2. **Presidente assina** (`POST /certificados/lotes/:codigo/assinar` com `{ senha }`; só quem é presidente; senha conferida). Antes disso os certificados são calculados na hora (lista muda se o líder corrigir horas). Ao assinar: grava presidente (código, nome, data, IP), **congela** um certificado por pessoa (dados copiados, código de validação, hash SHA-256 do conteúdo), lote vai a `aguardando_orientador`, gera o link do professor (token aleatório de 32 bytes, guardado só o hash, vale 30 dias) e manda o e-mail. Sem orientador configurado = 400 `CERTIFICADO_SEM_ORIENTADOR` (nada assina). Lote sem ninguém na equipe não é criado.
3. **Professor assina** (página pública `#/assinar/:token`, sem login): `GET /assinatura/:token` mostra projeto e certificados; `POST /assinatura/:token/codigo` manda código de 6 dígitos ao e-mail do lote (vale 10 min, uso único; novo pedido só 60 s depois); `POST /assinatura/:token/assinar` com `{ codigo }` (5 tentativas erradas invalidam o código). Ao assinar: grava nome, e-mail, data e IP, lote `assinado`, link deixa de valer, e-mail e aviso a cada pessoa. Link vencido ou usado = 404 `LINK_INVALIDO`.
4. **Pessoa baixa:** `GET /certificados` lista os da pessoa com a situação (`aguardando_presidente`, `aguardando_orientador`, `disponivel`); `GET /certificados/:codigo` devolve o certificado assinado (dela; o presidente baixa qualquer um do lote). PDF A4 paisagem com as duas assinaturas eletrônicas ("Assinado eletronicamente por ... em ..."), código de validação, endereço e QR.
5. **Validação pública:** `GET /validacao/:codigo` (sem login) e tela `#/validar/:codigo`: pessoa, projeto, período, horas, assinaturas e o hash. Código inexistente ou de lote não assinado = 404.

## Casos
- Projeto sai de Concluído com o lote `aguardando_presidente`: lote cancelado. Concluir de novo cria lote novo.
- Depois da assinatura do presidente, reabrir o projeto não muda nada (certificados congelados).
- `POST /certificados/lotes/:codigo/reenviar` (presidente): link novo ao professor (o anterior deixa de valer), para link vencido ou e-mail perdido.
- Presidente trocado: assina quem for presidente na hora.
- Pessoa sem login (saiu da EJ): o presidente baixa o PDF dela na tela do lote.
- E-mails saem na hora, fora da transação; falha de envio é registrada no log e não desfaz a assinatura (o aviso no sininho fica; o professor tem o "reenviar").

## Telas
- Meu perfil → cartão **Certificados**: os da pessoa com a situação e o PDF quando disponível; para o presidente, também **Para assinar** (lotes aguardando) com abrir/assinar.
- Tela do lote `#/certificados/:lote` (presidente): lista com período, horas e aviso de horas, botão "Assinar todos" (pede a senha), "Reenviar ao professor" e PDF de cada assinado.
- `#/assinar/:token` e `#/validar/:codigo`: fora do Layout, sem login, visual Konvex Jr.
- Configurações → Certificado: nome e e-mail do professor orientador.

## Fora
Assinatura ICP-Brasil, conferir o arquivo PDF enviado (a validação mostra os dados guardados), assinatura de mais de um professor, recusa pelo professor.

## Para quem constrói
Textos dos e-mails, layout das telas e do PDF, formato do código de validação (curto e legível).
