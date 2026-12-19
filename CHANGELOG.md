# Histórico de mudanças

O que mudou no sistema, nos dois repositórios. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), por data, porque o sistema não tem versões numeradas.

## Não publicado

- **Teste de invasão:** o site passa a mandar HSTS e política de conteúdo, o login responde no mesmo tempo para conta que existe e que não existe, a troca de senha limita as tentativas, a busca de pessoas e de projetos procura o texto como foi digitado e as dependências com alerta foram atualizadas.
- **Sessão encerrada vale na hora:** sair ou trocar a senha derruba o token de acesso na mesma hora (antes valia até 15 minutos). Quem troca a senha segue logado naquela aba.
- **Limite por conta no login:** vinte senhas erradas na mesma conta, de qualquer endereço, param as tentativas por 15 minutos. O "Esqueci a senha" libera a entrada.
- **Dados reservados:** o motivo da saída só aparece para quem cuida do cadastro de pessoas; o valor por hora das senioridades, só para quem simula preços ou configura; as permissões de cada cargo, só para quem gere a grade.
- **Área e cargo só o atual:** Cada pessoa tem uma área e um cargo, escolhidos no cadastro; saem a lista de períodos, Trocar cargo e o pedido de período. Quem é de outra área participa de Projetos como Assessor pela permissão nova.
- **Documentação reorganizada:** pastas por público, README novo e material interno fora do repositório.
- **Documentos em PDF:** apresentação, manual de uso e documento técnico, anexados na Biblioteca do projeto ERP Konvex.
- **Correção:** os dados fictícios voltam a carregar num banco vazio.

## 2026-12-10

- **Pente fino visual:** Visões em controle segmentado, cartões mais limpos e agenda com cor por tipo.

## 2026-12-07

- **Ajuda do Dash e sugestões:** Boas-vindas, passeios, tutoriais e caixa de sugestões.
- **Pendências de dezembro:** Novidade lida sai do sininho e ajustes da ajuda.
- **Pente fino de textos:** Telas com menos texto e confirmação ao descartar alterações.

## 2026-12-04

- **Relatórios com atraso, por projeto e por classe:** Coluna Com atraso, resumo por projeto e filtro de classe.

## 2026-12-02

- **Aniversário e histórico pela própria pessoa:** Tela de parabéns e pedido de períodos antigos aprovado pela gestão.
- **Google Agenda integrado:** Compromissos do Google na Agenda e reunião do sistema vira evento no Google.
- **Relatórios:** Contribuição, alocação e resumo por área.

## 2026-12-01

- **Cronograma do projeto:** Fases, pausas, horas, dependências e PDF do cronograma.
- **Requisitos e feriados nacionais:** Requisitos do projeto ligados às tarefas e feriados nacionais automáticos.
- **PDF dos requisitos:** Documento dos requisitos para o cliente.
- **Correções e acabamento:** Concluir e reabrir na ficha da tarefa e correções da lista de opcionais.

## 2026-11-30

- **Sininho refeito e avisos por e-mail:** Sininho em três partes, com Aprovar, e e-mails de tarefa e prazo.

## 2026-11-29

- **Histórico, lixeira e ocupação:** Histórico de cada tarefa, lixeira de 7 dias e ocupação por contagem.

## 2026-11-28

- **Quadro e aprovação:** Arrastar como no Trello e concluir tarefa pela aprovação em Em análise.

## 2026-11-27

- **Clientes, classe e contratos:** Vários clientes por projeto, classe do projeto e contratos só para a diretoria.

## 2026-11-26

- **Sessão de interface:** Login novo, menu em grupos, Dashboard enxuto e tabelas com ordenação.
- **Permissões por cargo:** Permissões pela grade de cargos, com hierarquia.

## 2026-11-22

- **Só o líder e equipe no cartão:** Líder escolhido na criação e equipe atual no cartão.
- **Visões da gestão:** Campinho e Alocação para gerentes e diretores.
- **Agenda e chamada:** Reuniões no sistema e chamada nas capacitações.
- **Textos, telas e botões:** Avisos no canto, menu de ações que vira e telas de página inexistente.
- **Precificação:** Simulador de preço com regras guardadas e documento preliminar.

## 2026-11-20

- **Conta:** Convite por e-mail, senha forte, Esqueci a senha e Manter conectado.
- **Pessoas:** Motivo de saída, fim do trainee, cursos e perfil obrigatório.
- **Central de avisos:** Sininho com tarefas recebidas, prazos e capacitações.
- **Visibilidade de projetos:** Todos veem o cartão de todos os projetos; detalhes só para quem pode.

## 2026-11-19

- **Projetos internos e geral da área:** Projeto interno e um projeto geral por área.
- **Dificuldade e ocupação semanal:** Ocupação da semana por pessoa.
- **Ajustes de tarefas:** Checklist com responsável, data de conclusão editável e projeto geral opcional.

## 2026-11-18

- **Perfil:** Foto de perfil e cartões de links.
- **Áreas por período:** Pessoa em várias áreas, cada uma com cargo e período.

## 2026-11-17

- **Quadro editável por projeto:** Colunas do quadro definidas por projeto.

## 2026-11-16

- **Trainee e projetos sigilosos:** Trainee com login e projetos sigilosos.

## 2026-11-15

- **Desempenho do carregamento:** Tela já vista abre na hora e se atualiza por trás.
- **Biblioteca e anexos:** Busca sem acento, anexos nas tarefas e visualização de PDF e imagem.

## 2026-11-14

- **Documento do sistema:** Documento de módulos, regras e quem vê e faz o quê, também em PDF.
- **Biblioteca:** Gestão, Base e Iniciativas juntas na Biblioteca.

## 2026-11-13

- **Organização do código:** Revisão de arquitetura, código por módulo e verificação de estilo em todo PR.
- **Correções e segurança:** Auditoria de segurança sem nada crítico e bloqueio de login depois de 5 senhas erradas.

## 2026-11-12

- **Interface Halo:** Menu lateral, claro e escuro em tudo e login em painel dividido.
- **Desempenho no celular:** Primeira tela de 4,8 s para 1,7 s no celular.
- **Fundação, parte 2:** Backup restaurado com sucesso num banco de teste e documentação do sistema real.

## 2026-11-09

- **Anexos:** Arquivos de até 20 MB nos documentos, na Base e nas Iniciativas, dentro do backup.
- **Capacitações:** Capacitações com calendário, inscrição até o início e material anexado.
- **Fundação, parte 1:** Testes automáticos em todo PR e ambiente de desenvolvimento com um comando.

## 2026-11-03

- **Fase 1 publicada:** Primeira versão no ar, com backup e banco fechado para a internet.
- **Tarefas e quadro dos projetos:** Tarefas e quadro de cada projeto.
- **Líder e comentários:** Líder de projeto, comentários em tarefas e registro de quem concluiu.
- **Tarefas avulsas:** Tarefas de Inovação, Capacitação e Execução e a tela Tarefas no menu.
- **Documentos com sigilo:** Documentos com sigilo Todos, Só gestão ou equipe de um projeto.
- **Sistema no celular:** Menu de baixo, listas em cartões e janelas em tela cheia no celular.
- **Acabamento da fase 2:** Indicadores da gestão, mensagens de erro claras, telas vazias que orientam e guia de uso.
- **Base de Inteligência:** Pesquisas, estudos e aprendizados com busca e filtros.
- **Iniciativas de inovação:** Iniciativas ligadas a projetos, itens da Base e tarefas de Inovação.

## 2026-10-30

- **Sessões 1 a 4: permissões, pessoas e projetos:** Permissões por papel, menu por permissão, Pessoas, Meu perfil, Configurações e Projetos com equipe.
- **Testes com banco real:** Testes com banco de verdade; membro vê só os projetos de que participa ou participou.
