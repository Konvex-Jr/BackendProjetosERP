# Visão geral da arquitetura

Como o sistema é feito hoje. O código é a referência ([ADR 009](../decisoes/009-codigo-e-a-referencia.md)): se este texto divergir dele, corrija o texto.

## O desenho em uma página

Um monólito modular: uma API, um banco e uma interface servida à parte.

```mermaid
flowchart LR
    N[Navegador] -- HTTPS --> P[Proxy]
    P --> I[Interface<br>React, arquivos estáticos]
    P -- /api --> A[API<br>Express e TypeScript]
    A --> B[(PostgreSQL)]
    A --> F[(Pasta de anexos)]
    A --> E[Servidor de e-mail]
    A --> G[Google Agenda]
```

A escolha vale pelo tamanho da Konvex, cerca de 30 pessoas. Um processo só é mais simples de publicar, testar e entender do que vários serviços.

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| API | Node.js 24, Express 4, TypeScript 5, SQL direto com `pg` |
| Interface | React 18 em JavaScript, Vite 7, Bootstrap 5, React Router |
| Banco | PostgreSQL 17, com migrações SQL numeradas |
| Testes | Jest na API, `node --test` na interface, Playwright no navegador |
| Infraestrutura | Docker Compose, proxy com HTTPS, GitHub Actions |

## A API em camadas

```mermaid
flowchart LR
    R[Rotas HTTP] --> S[Regras de acesso]
    R --> U[Casos de uso]
    U --> S
    U --> D[Domínio: entidades e cálculos]
    U --> I[Interfaces dos repositórios]
    I --> M[Memória, nos testes]
    I --> B[PostgreSQL]
```

- **Domínio** (`source/domain`): entidades que validam os próprios valores e cálculos puros, como ocupação e relatórios.
- **Casos de uso** (`source/useCases/<módulo>`): toda gravação passa por um deles ([ADR 010](../decisoes/010-estrutura-por-modulo-e-lint.md)).
- **Infraestrutura** (`source/infra`): rotas, repositórios, arquivos, e-mail e Google. Cada repositório tem duas versões, em memória e em banco. Por isso os testes de regra rodam sem banco.
- **Registro de módulos** (`source/modulos/registro.ts`): cada módulo declara ali as rotas, as permissões e o item de menu.

### Módulos

| Módulo | Faz |
| --- | --- |
| Painel | Avisos do sininho e relatórios |
| Pessoas | Cadastro, perfil, foto, períodos em áreas, aniversários e conta Google |
| Projetos | Projetos, equipe, líder, colunas do quadro, cronograma, requisitos e clientes |
| Tarefas | Quadro, aprovação, checklist, comentários, histórico, lixeira e ocupação |
| Agenda | Reuniões, prazos e capacitações num calendário |
| Capacitações | Inscrição, chamada, material e avaliações |
| Biblioteca | Textos, links e arquivos, com sigilo por item |
| Precificação | Simulador de preço; só as regras ficam gravadas |
| Ajuda | Passeios e tutoriais do Dash e caixa de sugestões |
| Anexos | Arquivos da Biblioteca, das tarefas e das capacitações |
| Configurações | Áreas, cargos, permissões, senioridades, classes, pausas e limites |

### Erros

Entrada inválida dá 400 e diz o campo. Sem login, 401. Sem permissão, 403. Item que a pessoa não pode saber que existe, 404. Conflito com outra gravação, 409. Tentativas demais, 429. Erro inesperado dá 500 com mensagem genérica, e o detalhe fica só no log.

### Rotinas

A própria API roda as rotinas, sem serviço à parte (`source/shared/agendador.ts`). Isso supõe uma única instância da API.

| Rotina | Quando |
| --- | --- |
| Enviar a fila de e-mails | A cada minuto |
| Enfileirar avisos de prazo | 7h, horário de São Paulo |
| Apagar de vez tarefas há mais de 7 dias na lixeira | 7h |
| Limpar e-mails antigos da fila | 7h |

## A interface

- `src/services` fala com a API, um arquivo por módulo; `src/pages` tem as telas; `src/lib` tem os cálculos puros, com teste.
- Cada página só é baixada quando aberta. O CI reprova o build que passa do limite de tamanho.
- Dados de telas já vistas ficam na memória da aba, por pessoa, e são limpos na troca de conta.
- A tela obedece ao que a API devolve (`podeAlterar`, `pode.editar`) e nunca repete a regra.

## Segurança

- **Identidade.** Senha com bcrypt. O convite (72 horas) e a redefinição (1 hora) usam link de uso único. O token de acesso dura 15 minutos e é assinado com RS256. O de renovação é guardado só como hash. Reapresentar um token já trocado encerra todas as sessões da pessoa. Sair, trocar a senha ou ser inativado vale na hora: o token de acesso leva o código da sessão e a API recusa o de uma sessão encerrada.
- **Tentativas.** Cinco senhas erradas bloqueiam o e-mail naquele endereço de rede por 15 minutos; trinta bloqueiam o endereço; vinte erros na mesma conta, de qualquer endereço, param as tentativas naquela conta. Na troca de senha do perfil, cinco senhas atuais erradas bloqueiam a pessoa pelo mesmo tempo. O login leva o mesmo tempo para conta que existe e que não existe.
- **Autorização.** Permissões lidas do banco a cada requisição ([ADR 011](../decisoes/011-permissoes-por-cargo.md)), somadas às regras por item. As duas camadas estão em [Regras e acesso](regras-e-acesso.md).
- **Arquivos.** Até 20 MB, só tipos de uma lista, com o tipo decidido pela extensão. O download sai como anexo, com as regras de leitura do item dono. Fotos de perfil são regravadas pelo servidor e ficam em endereço público impossível de adivinhar.
- **Google.** A permissão de cada pessoa é cifrada no banco. Só conecta a conta cujo e-mail é o do login.
- **Navegador.** A API só aceita a origem configurada. API e interface mandam cabeçalhos contra abertura em outra página e contra adivinhação de tipo, e pedem ao navegador que só use HTTPS. A interface manda uma política de conteúdo: só executa scripts do próprio endereço e só conversa com a própria API.
- **Privacidade.** Telefone e e-mail de cliente exigem permissão própria. A data de nascimento inteira só aparece para a pessoa e para quem cuida do cadastro dela. O sistema pede aos buscadores para não ser listado.

O que ainda falta está em [Dívida técnica](divida-tecnica.md).

## Ambientes

| Ambiente | Como sobe |
| --- | --- |
| Desenvolvimento | `npm run dev:docker` ([Ambiente e testes](../desenvolvimento/ambiente-e-testes.md)) |
| CI | GitHub Actions, em todo PR |
| Produção | Docker Compose ([Publicação](../operacao/publicacao.md)) |

Não há ambiente de homologação: a conferência final é feita no desenvolvimento, com dados fictícios.
