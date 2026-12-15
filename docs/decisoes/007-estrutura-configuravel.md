# ADR 007: áreas, cargos e senioridades são configuráveis

**Situação:** aceita (especificação original, outubro de 2026; escrita aqui em 15/12/2026).

## Contexto
A estrutura da empresa júnior muda a cada gestão: áreas se juntam, cargos mudam de nome.

## Decisão
Áreas (em árvore), cargos, senioridades e classes de projeto são registros do banco, editados em Configurações. O código não depende do nome de nenhum cargo.

## Consequências
- A diretoria reorganiza a estrutura sem publicar uma versão nova.
- Área e cargo fora de uso são desativados, não excluídos, para o histórico continuar legível. Senioridade que ninguém usa pode ser excluída.
- A área marcada como obrigatória (Projetos) não pode ser desativada, porque todos fazem parte dela.
