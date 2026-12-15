# ADR 006: pessoas não são excluídas

**Situação:** aceita (especificação original, outubro de 2026; escrita aqui em 15/12/2026).

## Contexto
Numa empresa júnior as pessoas entram e saem todo semestre. Tarefas, projetos, capacitações e decisões continuam ligados a quem fez.

## Decisão
Quem sai vira **Inativo**, com a data e o motivo da saída. O registro nunca é apagado: a rota `DELETE /usuarios/:codigo` só muda o status, e o banco recusa apagar uma pessoa com histórico.

## Consequências
- O histórico e os relatórios continuam certos depois da saída.
- Ao inativar, os períodos em áreas são encerrados e a pessoa perde o acesso na hora.
- O sistema guarda dados pessoais de quem já saiu. Prazo de guarda e anonimização (LGPD) ainda precisam ser decididos.
