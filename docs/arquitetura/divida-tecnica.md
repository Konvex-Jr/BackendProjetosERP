# Dívida técnica

O que está aberto, conferido no código em 18/12/2026. Resolveu um item? Tire daqui no mesmo PR.

## Segurança

| Item | Por que importa | Caminho |
| --- | --- | --- |
| Containers rodam como root | Uma falha na aplicação daria mais poder dentro do container | `USER` nos dois Dockerfiles, ajustando o dono da pasta de anexos |
| Token de acesso vale até 15 minutos depois de sair ou trocar a senha | Quem copiou o token segue entrando nesse intervalo (teste de invasão de 18/12/2026) | Guardar na pessoa a hora da última troca de senha e recusar token emitido antes |
| Login sem limite por conta | O limite é por endereço de rede; um ataque vindo de muitos endereços testa senhas sem parar | Aviso à gestão ou atraso crescente depois de muitas falhas na mesma conta |
| Telefone, e-mail pessoal e motivo de saída visíveis a todos os logados | Dado pessoal além do necessário para o trabalho | Decisão da diretoria; mostrar só à própria pessoa e a quem cuida do cadastro |
| Sem política de guarda de dados (LGPD) | Dados pessoais de quem saiu ficam guardados sem prazo | Depende de decisão da diretoria |
| Sem trilha de auditoria fora das tarefas | Mudança de permissão ou de cadastro não registra quem fez | Estender o histórico que as tarefas já têm |

## Operação

| Item | Por que importa | Caminho |
| --- | --- | --- |
| Backup manual | Depende de alguém lembrar | Rotina diária no servidor, com cópia fora dele |
| Sem homologação | Erro que só aparece em produção é visto pelos usuários | Segundo ambiente no mesmo servidor |
| Testes de navegador fora do CI | Rodam só na máquina de quem desenvolve | Levar ao menos o levantamento de telas para o CI |
| Uma instância só da API | Com duas, as rotinas rodariam em dobro | Trava no banco, se um dia for preciso |

## Código

| Item | Por que importa | Caminho |
| --- | --- | --- |
| Rotas sem tipo (`any`) | O compilador não confere o que chega do navegador | Tipar o callback de `Http.route` |
| Listas filtradas em memória | Serve para o volume atual, não para um muito maior | Levar o filtro ao SQL na tela que ficar lenta |
| Pacote de entrada perto do limite | Pouca folga para o que carrega em toda tela | Mover mais componentes para carregamento sob demanda |
| Versões maiores disponíveis (Express 5, React 19) | Ficar para trás encarece a troca | Uma entrega própria para cada uma |
