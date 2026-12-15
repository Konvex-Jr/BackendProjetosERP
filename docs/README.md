# Documentação

| Pasta | Para quem | O que tem |
| --- | --- | --- |
| [uso/](uso/manual.md) | Quem usa o sistema | Manual de uso |
| [arquitetura/](arquitetura/visao-geral.md) | Quem mantém o sistema | [Visão geral](arquitetura/visao-geral.md), [regras e acesso](arquitetura/regras-e-acesso.md), [modelo de dados](arquitetura/modelo-de-dados.md) e [dívida técnica](arquitetura/divida-tecnica.md). O [documento técnico](arquitetura/documento-tecnico.md) junta tudo num PDF |
| [decisoes/](decisoes/README.md) | Quem quer saber o porquê | Decisões de arquitetura (ADRs) |
| [desenvolvimento/](desenvolvimento/ambiente-e-testes.md) | Quem programa | Ambiente local e testes |
| [operacao/](operacao/publicacao.md) | Quem publica | Como a publicação funciona |
| [projeto-erp/](projeto-erp/README.md) | Quem atualiza o projeto no ERP | Requisitos, fases e tarefas carregados no próprio sistema |

O roteiro detalhado do servidor e os desenhos de cada entrega não ficam aqui, porque o repositório é público. Eles estão no próprio ERP, no projeto "ERP Konvex", aba Biblioteca, de gerente para cima.

Os PDFs são gerados por `npm run documentos` ([como funciona](../scripts/pdf/README.md)).
