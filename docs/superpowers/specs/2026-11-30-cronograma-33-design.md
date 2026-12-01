# Sessão 33: cronograma do projeto (design)

Data: 30/11/2026. Dividida em **33a** (cronograma, fases, pausas, horas, PDF, saída da prioridade das tarefas) e **33b** (requisitos). Este documento detalha a 33a e fixa as decisões da 33b.

## 1. Intenção

A Konvex monta hoje o cronograma de cada projeto numa planilha à parte (modelo fictício "ACME PET", em `~/Downloads/files (3)/`, não versionado) e manda o PDF ao cliente e à equipe para acompanhar o andamento, como faz com a precificação. O objetivo é tirar a planilha: o cronograma passa a viver no ERP, montado a partir das próprias tarefas do projeto, atualizado sozinho a cada conclusão ou tarefa nova, e o PDF sai a qualquer momento com o retrato do dia.

Sucesso: um projeto novo é lançado inteiro pela tela (fases e tarefas, responsável agora ou depois) e o PDF gerado tem a mesma leitura da planilha atual.

## 2. Metas, não-metas, anti-metas

**Metas (33a)**
- Fases do projeto (nome, cor, "o que fica pronto no fim da fase", ordem); tarefa ganha fase, "Pronto quando" e "Horas estimadas".
- Pausas e feriados da Konvex inteira, cadastrados uma vez em Configurações, descontados dos dias úteis de todos os cronogramas.
- Aba/visão Cronograma refeita no visual da planilha (grade por semana), editável pela própria tela.
- PDF do momento em duas versões: Visão geral e Detalhado.
- Prioridade das tarefas sai do banco, da API e das telas (a dos projetos fica).

**Não-metas**
- Horas não voltam para a ocupação, avisos, sobrecarga ou alocação (decisão da 32b segue: ocupação por contagem). As horas estimadas servem só ao cronograma.
- Página "Equipe e Carga" (horas × capacidade semanal), capacidade por pessoa e peso sênior/júnior: ficam para a 35 (Relatórios), se pedidas.
- Importar a planilha Excel.
- Arrastar barras no Gantt para mudar datas.
- Pausa própria de um projeto (só pausas da Konvex).

**Anti-metas** (falha mesmo funcionando)
- PDF com telefone/e-mail de cliente ou com dado de projeto que a pessoa não abre.
- Cronograma que diverge das tarefas (cópia separada que precisa ser mantida à mão).
- Usar "·" nos textos (regra do usuário; nas linhas de fase usar "de 04/11 a 17/02").
- Visual fora do design system "Konvex Jr" (Inter, marinho, laranja só acento, sem emoji, logo da Konvex).

## 3. Abordagens consideradas

- **A. Fases com tarefas dentro (escolhida pelo usuário).** Tabela de fases por projeto e campo de fase na tarefa; datas e % da fase calculadas das tarefas. Bate com a planilha atual (linha do tempo por fase + detalhado por tarefa).
- B. Marcar tarefas que aparecem no cronograma, sem fases: lista plana, fraca em projeto de 30+ tarefas e diferente da planilha.
- C. Tudo como hoje, com opção de esconder responsáveis: mais barato, mas expõe o trabalho interno e não tem a visão por fase que o cliente recebe.

## 4. Decisões do usuário (30/11)

1. Abordagem A; o PDF vai ao cliente e à equipe, só para atualização (como o da precificação).
2. Pausas e feriados valem para a Konvex inteira.
3. Entram Pessoas, Perfil e Horas estimadas ("leve": horas só no cronograma). A Konvex continua precificando e medindo tarefas por hora fora do sistema.
4. Requisitos com gerador (33b), lançados um a um ou por texto separado por `;`, tipos RF, RNF, RN e AC.
5. Dividir em 33a e 33b.
6. Design sempre pelo design system da Konvex.
7. Ordem das tarefas dentro da fase é automática (início, depois prazo, depois criação); o nº é sequencial no cronograma inteiro e pode mudar entre um PDF e outro quando datas mudam. Sem campo de ordem próprio.
8. "Depende de" passa a aceitar várias tarefas (como na planilha).
9. Início do projeto = `projeto.dataInicio` (kickoff), não a primeira tarefa.
10. Projeto geral da área não tem cronograma nem fases.

## 5. Desenho da 33a

### 5.1 Dados (migração 035)

- `fases_projeto`: `codigo UUID PK`, `projeto_codigo UUID NOT NULL REFERENCES projetos ON DELETE CASCADE`, `nome` (não vazio, único por projeto sem diferenciar maiúsculas), `entrega TEXT NULL` ("o que fica pronto no fim da fase"), `cor` (hex, mesmo formato das colunas), `ordem INT`, `UNIQUE (codigo, projeto_codigo)`. Mesmo padrão de `colunas_projeto` (015).
- `tarefas.fase_codigo UUID NULL` com FK composta `(fase_codigo, projeto_codigo) → fases_projeto (codigo, projeto_codigo)`: excluir a fase solta as tarefas (`ON DELETE SET NULL` só na coluna da fase; o builder confere a sintaxe que o PostgreSQL 16+ aceita, ou faz o "soltar" no caso de uso dentro da transação).
- `tarefas.pronto_quando TEXT NULL` (até 300 caracteres) e `tarefas.horas_estimadas NUMERIC(6,1) NULL` (> 0).
- `pausas_konvex`: `codigo`, `nome`, `tipo` (`feriado` | `pausa`), `inicio DATE`, `fim DATE` (inclusivo, `fim >= inicio`).
- Sai `tarefas.prioridade` e o tipo `prioridade_tarefa`. A migração não precisa de consulta prévia (o dado é descartado; backup antes, como sempre).
- `tarefa_dependencias (tarefa_codigo, depende_de_codigo)`, PK composta, as duas FKs para `tarefas` com `ON DELETE CASCADE`, CHECK de não depender de si mesma. A 035 copia `tarefas.depende_de_codigo` para a tabela nova e apaga a coluna. Mesmo projeto e sem ciclo: conferidos no caso de uso, só quando a lista muda (lição da 24b).
- `tarefa_eventos` (32b): mudanças de fase, "Pronto quando", horas e dependências entram no histórico como os demais campos.

### 5.2 Regras

- **Dias úteis**: segunda a sexta, menos os dias cobertos por qualquer pausa ou feriado da Konvex. Função pura no back (`domain/service`) e no front (`src/lib`), com teste, mesma regra nas duas pontas.
- **Fase**: início = menor início das suas tarefas; prazo = maior prazo; dias úteis entre os dois; % = concluídas ÷ total. Fase sem tarefas mostra "—" e não tem barra.
- **Ordem e nº**: fases pela `ordem`; tarefas dentro da fase por início, prazo e data de criação; nº de 1 a N na ordem final (fases, depois "Sem fase"). A coluna "Depende de" mostra os nºs das predecessoras ("14, 17"); predecessora na lixeira é ignorada sem perder o vínculo, para cada vínculo (regra da 32b).
- **Dependências**: a tela e a ficha deixam escolher várias tarefas do mesmo projeto; ciclo = 400 com mensagem dizendo qual tarefa fecha o ciclo. Onde hoje se usa `dependeDe` (Gantt antigo, ficha, histórico, lixeira, API), passa a lista `dependeDe: []`; a resposta deixa de ter o campo único.
- **Tarefas sem fase** aparecem num grupo "Sem fase" no fim (tela e PDF Detalhado; fora da Visão geral).
- **Marcos**: Início = `projeto.dataInicio`; Prazo final = `projeto.dataFim`; Conclusão prevista = maior prazo entre as tarefas do projeto; Folga = dias úteis entre os dois (negativa = atraso, mostrada em vermelho). Sem tarefas: Conclusão prevista e Folga = "—". A grade vai da semana do menor entre início do projeto e primeira tarefa até a semana do maior entre prazo final e conclusão prevista.
- **Projeto geral**: sem botão Cronograma; `PUT /fases` e `codigoFase` em tarefa do geral = 400 `PROJETO_GERAL_FIXO`.
- **Entram no cronograma** todas as tarefas do projeto fora da lixeira, inclusive as arquivadas (concluídas há mais de 14 dias).
- **Status na grade**: A fazer (pendente), Em andamento (andamento), Em análise (analise), Concluído (concluída). Cor da linha: concluída verde claro, andamento/análise amarelo claro, a fazer sem fundo; prazo vencido e aberto em vermelho.
- **Pessoas** = quantidade de responsáveis; **Perfil** = contagem por senioridade dos responsáveis ("2 sêniores + 1 júnior"; sem senioridade conta como "sem senioridade"; sem responsável = "—").
- **Esforço total** = soma das horas estimadas (tarefas sem horas não contam; o resumo diz "de N tarefas com horas").
- **Permissões**: vê o cronograma e gera o PDF quem abre o projeto completo (`acessoAoProjeto = completo`). Cria, edita, reordena e exclui fases quem organiza o quadro (mesma regra do "Editar colunas": líder e gestão). Tarefas seguem as regras atuais (`regrasTarefa`). Pausas: lê todo logado; grava `config.estrutura`.
- **Excluir fase** com tarefas: confirma e solta as tarefas para "Sem fase".

### 5.3 API

- `GET/PUT /projetos/:codigo/fases` (lista inteira, como `PUT /colunas`: cria, renomeia, reordena e exclui numa transação; código fora do conjunto atual = 409 `CRONOGRAMA_MUDOU`).
- Tarefa: `codigoFase`, `prontoQuando`, `horasEstimadas` e `dependeDe` (lista de códigos; aceita também o código único antigo por compatibilidade com front em cache) em POST/PUT e na resposta; fase de outro projeto = 400. `prioridade` some da resposta; se chegar no corpo, é ignorada (front antigo em cache não quebra).
- `GET /pausas` (todo logado) e `PUT /config/pausas` (lista inteira, `config.estrutura`).
- O cronograma é montado no front a partir de projeto, fases, tarefas e pausas (sem rota própria). Se o builder achar que uma rota `GET /projetos/:codigo/cronograma` simplifica o PDF e a tela, pode criar; a regra de cálculo fica num lugar só.

### 5.4 Tela

- Aba Tarefas do projeto: o botão "Cronograma" (já existe) passa a mostrar a nova grade. Depois de criar um projeto, a tela abre o projeto já na visão Cronograma.
- Topo: cartões Início, Prazo final, Conclusão prevista, Folga até o prazo, Esforço, Equipe (como na planilha); botões "Nova fase", "PDF" (escolhe Visão geral ou Detalhado).
- Grade: colunas da esquerda (nº, Tarefa, Pronto quando, Início, Prazo limite, Status, Dias úteis, Horas, Pessoas, Perfil, Depende de, Responsáveis) e calendário por semana (segunda) com meses no topo; semana inteira em pausa em cinza, semana com feriado marcada no topo (amarelo do design system ou o tom equivalente), barra clara no trecho em pausa, datas de início e fim na barra, linha de hoje. No celular, colunas reduzidas (Tarefa fixa ao rolar, como hoje).
- Linha da fase com a cor da fase: "FASE 2  Tutores e serviços  de 04/11 a 17/02  Cadastros prontos para alimentar a agenda" (sem "·"), ⋯ com Editar e Excluir.
- Dentro de cada fase, linha rápida "+ Adicionar tarefa" (título, início, prazo; Enter grava e deixa a linha aberta para a próxima). Clicar numa tarefa abre a ficha (`TaskModal`), que ganha Fase, Pronto quando e Horas estimadas.
- Configurações: aba "Pausas e feriados" (lista com nome, tipo, de, até; `config.estrutura`).
- Prioridade sai da `TaskModal`, do cartão, dos filtros e da ordenação.

### 5.5 PDF

- Mesmo caminho da precificação: portal `.impressao-raiz`, impressão do navegador, `print-color-adjust: exact`, logo e tokens do design system. Página A4 paisagem; a grade encolhe as semanas para caber na largura; o Detalhado pode ter várias páginas (cabeçalho do calendário repetido).
- **Visão geral**: cabeçalho (nome do projeto, nomes dos clientes, período, quantidade de pessoas), cartões do resumo, linha do tempo por fase (Fase, O que fica pronto, Início, Prazo limite, Dias úteis, barra), pausas e marcos, "Datas importantes" (início, feriados, pausas, prazo final, conclusão prevista no período do projeto), "Como ler".
- **Detalhado**: tudo da grade da tela, sem nomes de pessoas (só Pessoas e Perfil).
- Nunca telefone/e-mail de cliente. Data de geração no rodapé.

### 5.6 Testes e e2e

- Back: dias úteis com pausas e feriados, PUT de fases (409, exclusão solta tarefas, geral recusado), campos novos da tarefa, várias dependências (outro projeto, ciclo, lixeira), prioridade ignorada, pausas (permissão), migração 035 (cópia das dependências antigas; migrar até o fim antes de usar o repositório atual, lição da 32c). Procurar todo uso de `depende_de_codigo` e `prioridade` no SQL.
- Front: `src/lib` do cronograma (fases, marcos, folga, perfil, semanas e pausas), testes `node:test` em `test/`.
- e2e `e2e/cronograma-33a.mjs`: gerente cria projeto, cai no Cronograma, cria duas fases, lança tarefas pela linha rápida, conclui uma, gera os dois PDFs (conteúdo no portal), membro de fora não abre; 375 px escuro. Levantamento de 52 telas.

## 6. 33b: requisitos (decidido, detalhar na sessão)

- Aba "Requisitos" no projeto. Tipos: RF (funcional), RNF (não funcional), RN (regra de negócio), AC (critério de aceite). Código gerado por tipo em sequência (RF01, RF02...), continuando do maior existente.
- Lançar um a um ou colar texto separado por `;` com um tipo escolhido.
- Tarefa liga a vários requisitos do projeto; cronograma mostra as faixas ("RF04–06").
- Requisito ligado a tarefa não se exclui, só se edita.
- PDF: Detalhado ganha a coluna Requisitos e a lista no fim; Visão geral pode levar a lista.

## 7. Deixado ao builder

- Nomes exatos de arquivos, componentes e mensagens de erro (seguindo os padrões do repo e o `mensagensDeErro.ts`).
- Paleta de cores das fases (tokens do design system; padrão em sequência ao criar).
- Como dividir a grade em páginas no PDF Detalhado.
- Rota de cronograma própria ou montagem no front (5.3).
