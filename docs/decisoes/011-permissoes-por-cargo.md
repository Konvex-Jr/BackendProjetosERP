# ADR 011: permissões vêm do cargo

**Situação:** aceita (26/11/2026, depois da reunião com as lideranças; escrita aqui em 15/12/2026). Substitui os três papéis fixos (diretor, gerente e membro).

## Contexto
Com três papéis fixos, todo gerente via tudo e qualquer ajuste de acesso exigia mudar o código. A Konvex precisava de acesso por área e de uma hierarquia clara.

## Decisão
1. Cada cargo tem uma **posição** (1 é o presidente) e uma **lista de permissões**, editada numa grade em Configurações. Quem não tem cargo e quem é trainee usam conjuntos próprios.
2. Cada pessoa só altera cargos e pessoas **abaixo** do seu cargo, e só concede permissão que ela mesma tem. O presidente pode tudo.
3. As regras que dependem da relação com o item (autor, responsável, líder, equipe) continuam **fixas no código**, uma por módulo, em `source/shared/seguranca/`.
4. Permissões são lidas do banco a cada requisição, e não guardadas no token.

## Consequências
- A mudança na grade vale no clique seguinte.
- A rota confere a ação, nunca o nome do cargo.
- Cada requisição autenticada custa algumas consultas a mais, o que é aceitável para o tamanho da Konvex.
- Em projetos e tarefas vale o cargo na área Projetos; no resto do sistema, o cargo mais alto da pessoa.
