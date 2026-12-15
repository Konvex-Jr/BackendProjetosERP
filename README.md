# ERP Konvex: API

[![CI](https://github.com/Konvex-Jr/BackendProjetosERP/actions/workflows/ci.yml/badge.svg)](https://github.com/Konvex-Jr/BackendProjetosERP/actions/workflows/ci.yml)

API do sistema interno da Konvex Jr. Reúne pessoas, projetos, tarefas, agenda, capacitações, Biblioteca e relatórios da empresa júnior, com o acesso definido pelo cargo de cada pessoa.

A interface fica em [FrontendProjetosERP](https://github.com/Konvex-Jr/FrontendProjetosERP).

![Dashboard do sistema, com dados fictícios](docs/imagens/painel.png)

**Tecnologias:** Node.js, Express, TypeScript e PostgreSQL 17, com SQL direto (sem ORM). Testes em Jest. Docker em desenvolvimento e em produção.

## Começar

Você precisa de Git, Node.js 20 ou mais novo (o CI e a produção usam o 24) e Docker com o Compose.

```bash
git clone https://github.com/Konvex-Jr/BackendProjetosERP.git
cd BackendProjetosERP
npm ci
npm run dev:docker          # PostgreSQL e API em http://localhost:5001
npm run dados:ficticios     # pessoas, projetos, tarefas e capacitações de exemplo
```

Documentação das rotas (Swagger): http://localhost:5001/api-docs. Depois, suba a interface pelo [README do frontend](https://github.com/Konvex-Jr/FrontendProjetosERP#começar).

| Conta de exemplo | Senha | Papel |
| --- | --- | --- |
| `dev@konvexjr.com.br` | `konvex-dev` | Presidente |
| `gabi@dev.konvex` | `Konvex@123` | Gerente de Projetos |
| `bia@dev.konvex` | `Konvex@123` | Assessora e líder de projeto |
| `caio@dev.konvex` | `Konvex@123` | Assessor |

Portas ocupadas, banco sem Docker e testes de integração: [Ambiente e testes](docs/desenvolvimento/ambiente-e-testes.md).

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev:docker` | Sobe o banco e a API (reconstrói a imagem) |
| `npm run dados:ficticios` | Carrega os dados de exemplo pela API |
| `npm run build` | Compila o TypeScript |
| `npm test` | Testes de unidade e de HTTP, sem banco |
| `npm run test:integracao` | Testes contra um PostgreSQL real e descartável |
| `npm run lint` e `npm run format:check` | Estilo do código, cobrado no CI |

## Organização do código

```
source/
  domain/            entidades, enums, interfaces dos repositórios e cálculos
  useCases/<módulo>/ o que o sistema faz, agrupado por módulo
  infra/             HTTP, repositórios (memória e PostgreSQL), arquivos, e-mail e Google
  modulos/           registro único de módulos, permissões e menu
  shared/            segurança, erros, datas e rotinas agendadas
migrations/          SQL numerado, aplicado quando a API sobe
test/                unidade, HTTP e integração
docs/                documentação
deploy/              compose de produção e modelo das variáveis
```

## Documentação

| Quero | Leia |
| --- | --- |
| Usar o sistema | [Manual de uso](docs/uso/manual.md) |
| Entender como ele é feito | [Visão geral da arquitetura](docs/arquitetura/visao-geral.md) |
| Saber quem vê e faz o quê | [Regras e acesso](docs/arquitetura/regras-e-acesso.md) |
| Mudar o código | [Como contribuir](CONTRIBUTING.md) |
| Saber o que mudou | [Histórico de mudanças](CHANGELOG.md) |
| Relatar uma falha de segurança | [Segurança](SECURITY.md) |

Índice completo em [docs/](docs/README.md).

## Licença

Uso proprietário da Konvex Jr.; o código está publicado só para consulta. Veja a [licença](LICENSE).
