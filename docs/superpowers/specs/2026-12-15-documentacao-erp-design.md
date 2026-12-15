# Documentação do sistema como projeto dentro do ERP (15/12/2026)

## Intenção
O sistema está quase concluído. A documentação vive nos repositórios (doc 06, guia de uso, arquitetura, ADRs, specs), longe de quem usa o ERP. A ideia (usuário, 07/12; aprovada em 15/12) é registrar o próprio ERP como um projeto interno dentro dele, para que a gestão e quem assumir depois (próxima diretoria, outro dev) achem regras, requisitos, histórico e o que falta num lugar que a Konvex já usa.

## Objetivos
- Um projeto interno "ERP Konvex" com requisitos, fases, tarefas e itens da Biblioteca ligados.
- O PDF de requisitos (33c) passa a ser o documento do sistema para quem não lê código.
- Carga repetível: rodar de novo depois de uma sessão atualiza o projeto sem duplicar nada.

## Fora do escopo
- Código novo no produto (telas, rotas, migração). Só usa o que já existe.
- Mudar permissões (a ideia "tirar o histórico de cargos e atribuir só permissão" foi para depois, usuário, 15/12).
- Detalhes da VPS, segredos, `.env`, comandos de publicação: nada disso entra no ERP.

## O que não pode acontecer
- Duplicar requisitos, fases, tarefas ou itens ao rodar de novo.
- Apagar ou mudar algo criado à mão no projeto por uma pessoa (o script só mexe no que ele mesmo criou).
- Avisos e e-mails em massa para a equipe por causa da carga.

## Abordagens consideradas
1. **Script que fala com a API, com o conteúdo em arquivos do repositório (escolhida).** Igual ao `scripts/dados-ficticios.mjs`: login, chamadas HTTP, nada direto no banco. Funciona em dev e em produção, passa por todas as regras do sistema e pode ser revisado no PR.
2. **Cadastro à mão pela tela.** Sem código, mas são cerca de 100 requisitos, 6 fases e 30 tarefas. Não dá para repetir nem revisar, e fica velho na primeira sessão.
3. **Migração SQL com os dados.** Rápida, mas pula as regras do sistema, mistura dados de uso com o esquema e roda em todo banco novo, inclusive no de teste.

## Desenho
### Fonte da verdade
O repositório continua sendo a fonte (decisão do Claude: o Claude Code lê `docs/` e `.konvex/` e não acessa o ERP de produção). O ERP é uma cópia legível, atualizada rodando o script de novo. O `.konvex/roteiro.md` segue valendo para o trabalho; as tarefas do ERP espelham o que falta.

### Conteúdo (arquivos versionados em `docs/sistema/projeto-erp/`)
- `projeto.json`: nome "ERP Konvex", tipo interno, área (Inovação; o script procura pelo nome e falha com mensagem clara se não achar), classe (a mais próxima existente, por exemplo "SaaS" ou "Sistema"; se não houver, falha e diz qual criar), descrição curta, datas (início 2026-09 da fase 1; fim previsto 2027-03).
- `requisitos.json`: lista `{ tipo, texto }`, tirada do doc 06 seções 1 a 3 e do `02_requisitos.md`. Regras de acesso e de negócio viram RN, telas e funções viram RF, segurança/desempenho/backup viram RNF, e os critérios conferidos pelos e2e viram AC. O requisito não tem campo de módulo: o texto começa pelo módulo ("Tarefas: ..."). Cerca de 100 itens.
- `fases.json` e `tarefas.json`: fases = blocos do histórico (Fundação: fases 1 a 4; Módulos: 15 a 22; Áreas e tarefas: 23 a 28; Gestão: 29 a 35; Acabamento: 29b, pente fino, documentação; Próximas: 37, 30, 36). Cada sessão publicada vira uma tarefa concluída na sua fase, com datas reais de início e conclusão e "pronto quando" = o que foi entregue (uma linha). O que falta vira tarefa aberta, sem prazo.
- Biblioteca, ligada ao projeto: um item por documento, com o Markdown do repositório como conteúdo e link para o arquivo no GitHub. Itens: guia de uso; documento do sistema (doc 06, dividido por seção por causa do limite de 50 mil caracteres); arquitetura e modelo de dados (03, 04); ADRs; revisão de arquitetura (05). Sigilo: guia de uso "todos"; o resto "gestão" (decisão do Claude: técnico, sem segredo, mas não interessa a todos). Tags `documentacao`, `erp`.

### Script `scripts/documentacao-erp.mjs` (`npm run documentacao:erp`)
- Variáveis `API_URL`, `ERP_EMAIL`, `ERP_SENHA` (produção permitida, ao contrário do `dados-ficticios`; pede `--confirmar` quando o `API_URL` é de produção). Login pela conta de quem roda (presidente ou diretor).
- Casa o que já existe pelo nome ou título: projeto, fase, tarefa e item da Biblioteca. Requisito não tem campo livre para um identificador (e o texto sai no PDF), então é casado pelo texto exato: texto que sumiu do arquivo é excluído (se não tiver tarefa ligada; senão só é listado), texto novo é criado. Nada fora da lista do arquivo é tocado; na dúvida, o script lista no relatório e não mexe.
- Primeiro mostra o que faria (criar/atualizar/excluir por tipo); só grava com `--gravar`.
- Responsável das tarefas: quem roda o script. Sem avisos: o script cria as tarefas já concluídas pela rota existente; se a regra da 32a mandar para "Em análise", conclui como gestão (a confirmar no plano).

### Testes
- Funções puras do script (montar o plano de mudanças a partir do estado atual e do conteúdo) com teste em `test/`.
- Rodar contra a stack de dev duas vezes: a segunda deve dizer "nada a mudar". Conferir pela tela o projeto, o cronograma, o PDF de requisitos e a Biblioteca.

## Deixado para quem constrói
- Texto de cada requisito e de cada tarefa (revisado pelo usuário no PR).
- Ordem das chamadas e tratamento de erro do script.
- Cores das fases.
