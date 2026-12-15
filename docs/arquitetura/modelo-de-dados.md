# Modelo de dados

As tabelas do banco, conferidas em 15/12/2026 (migrações 001 a 041; a 040 está reservada para o certificado). Mudou uma tabela? Atualize este arquivo no mesmo PR.

Chaves são UUID na coluna `codigo`, salvo onde indicado. Quem aponta para `usuarios` em geral usa `RESTRICT`: o banco recusa apagar uma pessoa com histórico ([ADR 006](../decisoes/006-pessoas-nao-sao-excluidas.md)).

## As relações principais

```mermaid
erDiagram
    usuarios ||--o{ periodos_area : "passou por"
    areas ||--o{ periodos_area : ""
    cargos ||--o{ periodos_area : ""
    cargos ||--o{ cargo_permissoes : "concede"
    areas ||--o{ projetos : ""
    projetos ||--o{ projeto_membros : ""
    usuarios ||--o{ projeto_membros : ""
    projetos ||--o{ colunas_projeto : ""
    projetos ||--o{ fases_projeto : ""
    projetos ||--o{ requisitos_projeto : ""
    projetos ||--o{ tarefas : ""
    colunas_projeto ||--o{ tarefas : "etapa"
    tarefas ||--o{ tarefa_responsaveis : ""
    tarefas ||--o{ tarefa_eventos : "histórico"
    projetos ||--o{ biblioteca_itens : ""
```

## Pessoas e acesso

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `usuarios` | Cadastro, contato, foto, curso, ingresso, entrada, saída e motivo, nascimento, senha em hash | Status `ativo`, `trainee` ou `inativo`. Área e cargo não ficam aqui |
| `areas` | Nome, área pai, ativa, tem projeto geral, obrigatória | Em árvore. Projetos é a obrigatória |
| `cargos` | Nome, posição, lidera a área, ativo | Posição 1 é o presidente |
| `periodos_area` | Pessoa, área, cargo, início e fim | Fim exclusivo; vazio é o período atual. Períodos na mesma área não se cruzam |
| `pedidos_periodo` | Pedido de inclusão de período passado e a decisão | Não vale como período até ser aprovado |
| `senioridades` | Nome, ordem, valor-hora | O simulador usa o valor digitado, não este |
| `cargo_permissoes` | Permissões de cada cargo | Chaves do catálogo no código |
| `conjunto_permissoes` | Permissões de quem não tem cargo e de trainee | |

## Conta e sessão

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `refresh_tokens` | Sessões abertas | Só o hash. `girado` marca o token já trocado |
| `links_senha` | Links de convite e de redefinição | Só o hash, com uso único e validade |
| `google_contas` | Conta Google conectada | Permissão cifrada |
| `google_estados` | Conexões em andamento | Vida curta |

## Projetos

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `projetos` | Nome, descrição, datas, status, tipo, área, classe, líder, clientes | `tipo` é `cliente` ou `interno`. `geral_da_area` marca o projeto geral. `clientes` é uma lista em JSON |
| `classes_projeto` | Classes do formulário | Sem exclusão |
| `projeto_membros` | Passagens pela equipe: função, entrada e saída | No projeto geral não há registro: a equipe vem dos períodos na área |
| `liderancas_projeto` | Quem liderou e quando | Uma aberta por projeto. Usada nos relatórios |
| `colunas_projeto` | Etapas do quadro: nome, cor, ordem, papel | Papel `entrada`, `meio`, `analise` ou `concluida` |
| `fases_projeto` | Fases do cronograma | Excluir a fase solta as tarefas |
| `requisitos_projeto` | Requisitos por tipo, com número | Ligado a tarefa, não se exclui |
| `pausas_konvex` | Pausas e feriados locais | Feriados nacionais são calculados na interface |

## Tarefas

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `tarefas` | Título, datas, status, coluna, posição, fase, pronto quando, horas, conclusão | O status vem do papel da coluna. `excluida_em` marca a lixeira |
| `tarefa_responsaveis` | Responsáveis | |
| `tarefa_checklist_itens` | Itens, com ordem e responsável | |
| `tarefa_comentarios` | Comentários | |
| `tarefa_dependencias` | De quais tarefas ela depende | Mesmo projeto e sem ciclo, conferidos no caso de uso |
| `tarefa_requisitos` | Requisitos atendidos | O banco garante que são do mesmo projeto |
| `tarefa_eventos` | Histórico de cada mudança | Copia o título e o projeto, e fica mesmo se a tarefa for apagada |

## Agenda e capacitações

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `reunioes`, `reuniao_participantes` | Reuniões e convidados | `google_estado` diz se o evento está no Google |
| `capacitacoes` | Título, data, hora, duração, instrutor, vagas, tipo, sala | |
| `capacitacao_inscricoes` | Inscritos e presença | Presença vazia até a chamada |
| `capacitacao_feedbacks` | Nota de 1 a 5 e comentários | Só de quem compareceu |

## Biblioteca e arquivos

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `biblioteca_itens` | Título, texto, links, tags, projeto, sigilo, autor | Sigilo `todos`, `gestao`, `projeto` ou `diretoria` |
| `anexos` | Nome, tipo, tamanho e arquivo no disco | Dono `biblioteca`, `capacitacao` ou `tarefa`, sem chave estrangeira. A aplicação apaga junto, e o script `conferirAnexos` acha os que sobraram |

## Avisos, ajuda e configuração

| Tabela | Guarda | Observações |
| --- | --- | --- |
| `avisos` | Novidades do sininho | As pendências são calculadas na hora, não gravadas |
| `emails_pendentes` | Fila de e-mails | Gravada na mesma transação da ação |
| `rotinas_execucao` | Último dia de cada rotina diária | Evita repetir depois de reiniciar |
| `ajuda_vistas` | O que cada pessoa já viu do Dash | |
| `sugestoes` | Problemas e melhorias enviados | |
| `config_avisos`, `regras_precificacao` | Limite de sobrecarga e regras do simulador | Uma linha cada |
| `schema_migrations` | Migrações já aplicadas | |

## Migrações

Arquivos SQL numerados em `migrations/`, aplicados em ordem quando a API sobe, cada um uma única vez. Uma migração publicada não se edita: a correção é a próxima.
