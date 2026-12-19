# Acesso e permissões

Resumo de quem pode o quê. As regras completas, com os códigos de erro, estão em [Regras e acesso](regras-e-acesso.md).

## Duas camadas

1. **Permissões do cargo.** Cada cargo tem uma lista de permissões, editada em Configurações. A API lê essa lista do banco a cada requisição, então a mudança vale na hora.
2. **Relação com o item.** Autor, responsável, líder, integrante da equipe e instrutor têm direitos sobre aquele item, seja qual for o cargo.

Cada pessoa tem uma área e um cargo só, e as permissões vêm desse cargo. Quem é de outra área participa de Projetos como Assessor, se o cargo tem a permissão "Participa da área Projetos"; nos projetos e tarefas, vale esse nível. A presidência pode tudo, e ninguém altera um cargo igual ou acima do seu.

## Quem abre um projeto

Todos veem o cartão de todos os projetos: nome, área, situação, líder, equipe e progresso. Abre por inteiro quem:

- está ou esteve na equipe;
- tem "Abre os projetos da área" e o cargo na mesma área do projeto;
- tem "Abre todos os projetos".

O projeto geral de uma área abre para quem é dela. Contato de cliente exige permissão própria, mesmo para quem abre o projeto.

## Quem lê um item da Biblioteca

| Sigilo | Quem lê |
| --- | --- |
| Todos | Quem usa a Biblioteca |
| Equipe do projeto | Quem abre o projeto |
| Só gestão | Quem tem "Ver todos os itens" |
| Só diretoria | Quem tem "Vê dados do cliente e contratos" |

## Permissões padrão

Como cada cargo nasce. A presidência pode ter mudado a grade em produção.

| Permissão | Diretor | Gerente | Assessor | Trainee |
| --- | --- | --- | --- | --- |
| Ver Pessoas | Sim | Sim |  |  |
| Gerir pessoas | Sim | Sim |  |  |
| Ver Projetos | Sim | Sim | Sim | Sim |
| Abre os projetos da área | Sim | Sim |  |  |
| Abre todos os projetos | Sim |  |  |  |
| Criar e editar projetos | Sim | Sim |  |  |
| Excluir projetos | Sim |  |  |  |
| Pode ser líder de projeto | Sim | Sim | Sim |  |
| Vê dados do cliente e contratos | Sim |  |  |  |
| Ver Tarefas | Sim | Sim | Sim | Sim |
| Organizar tarefas de todos | Sim | Sim |  |  |
| Aprovar tarefas | Sim | Sim |  |  |
| Ver a agenda | Sim | Sim | Sim | Sim |
| Agenda de todos | Sim | Sim |  |  |
| Criar reuniões | Sim | Sim | Sim | Sim |
| Ver Capacitações | Sim | Sim | Sim | Sim |
| Criar capacitações | Sim | Sim |  |  |
| Fazer a chamada | Sim | Sim |  |  |
| Usar a Biblioteca | Sim | Sim | Sim |  |
| Ver todos os itens | Sim | Sim |  |  |
| Gerir a Biblioteca | Sim | Sim |  |  |
| Ver Relatórios | Sim | Sim |  |  |
| Relatórios de toda a EJ | Sim |  |  |  |
| Relatórios da própria área | Sim | Sim |  |  |
| Simular precificação | Sim | Sim |  |  |
| Visões da gestão | Sim | Sim |  |  |
| Lidera todas as áreas | Sim |  |  |  |
| Ver Configurações | Sim |  |  |  |
| Áreas, cargos e senioridades | Sim |  |  |  |
| Regras de precificação | Sim |  |  |  |
| Permissões | Sim |  |  |  |
| Ler sugestões | Sim |  |  |  |
