# Como contribuir

Vale para os dois repositórios: este e o [FrontendProjetosERP](https://github.com/Konvex-Jr/FrontendProjetosERP). Para subir o sistema, comece pelo [README](README.md).

## Fluxo

1. Parta da `main` atualizada: `git switch main && git pull --ff-only && git switch -c feat/<assunto>`.
2. Faça a mudança com os testes junto. Uma branch trata de um assunto.
3. Rode `npm run lint && npm run format:check && npm test` no repositório que mudou (no backend, também `npm run build`).
4. Abra um PR para a `main`. Ela só recebe mudança por PR com o CI verde; não há push direto nem force-push.
5. Mudou os dois repositórios? Abra um PR em cada um e cite um no outro.

A publicação em produção é manual e vem sempre depois do merge. Veja [Publicação](docs/operacao/publicacao.md).

## Commits

[Conventional Commits](https://www.conventionalcommits.org/pt-br/) em português: `tipo(escopo): descrição no imperativo`, até 72 caracteres, sem ponto final. O corpo explica o porquê.

- **Tipos:** `feat`, `fix`, `refactor`, `test`, `docs`, `db`, `build`, `ci`, `chore`, `perf`. Formatação pura é `chore`.
- **Escopos:** `auth`, `pessoas`, `projetos`, `config`, `tarefas`, `capacitacoes`, `biblioteca`, `anexos`, `permissoes`, `modulos`, `infra`, `ui`.
- **Exemplo:** `feat(tarefas): permitir anexos nas tarefas`.

## O que o revisor confere

- **Teste:** regra nova tem teste novo.
- **Erros:** entrada inválida dá 400 e diz qual campo está errado, nunca 500.
- **Permissão:** ação nova entra no catálogo (`source/shared/seguranca/catalogoPermissoes.ts`). A tela só obedece aos `pode...` que a API devolve.
- **Banco:** mudança de tabela é uma migração nova e numerada. Migração publicada não se edita.
- **Repositório novo:** interface, versão em memória, versão em banco e método nas duas factories.
- **Tela nova:** item em `source/modulos/registro.ts`, rota com `lazy()` no `App.jsx`, ícone, versão de celular e tema escuro. Rode o levantamento no navegador (`npm run e2e` no frontend).
- **Documentação:** mudou regra de acesso, tabela ou tela? Atualize no mesmo PR [Regras e acesso](docs/arquitetura/regras-e-acesso.md), [Modelo de dados](docs/arquitetura/modelo-de-dados.md) ou o [Manual de uso](docs/uso/manual.md).
- **Uso de IA:** diga no PR o que ela gerou e como você conferiu.

## O que não entra neste repositório

Ele é público. Senhas, chaves, dados de pessoas ou clientes e detalhes do servidor (endereços, caminhos, comandos de publicação) ficam fora. O teste `documentacaoPublica` barra os casos mais comuns.
