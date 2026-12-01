# Sessão 33b: requisitos, feriados nacionais e cronograma só do líder (design)

Data: 01/12/2026. Continua `2026-11-30-cronograma-33-design.md` (seção 6 fixou os requisitos; aqui ficam os detalhes). Migração 036.

## 1. Intenção

A 33a tirou o cronograma da planilha. A 33b completa a documentação que a Konvex manda ao cliente: os **requisitos** do projeto (RF, RNF, RN, AC) passam a viver no ERP, ligados às tarefas que os atendem, e entram no PDF. Junto vêm dois ajustes pedidos pelo usuário em 01/12:

- **Feriados nacionais automáticos:** o cronograma já desconta os feriados nacionais de cada ano, sem cadastro; a diretoria cadastra só os locais e as pausas. Até hoje, produção não desconta nenhum feriado.
- **Cronograma é do líder para cima:** só o líder do projeto e a gestão alteram o cronograma; os demais só consultam.

Sucesso: o líder lança os requisitos colando o texto do documento do cliente, liga as tarefas a eles, e o PDF Detalhado mostra a coluna Requisitos e a lista no fim, com feriados nacionais descontados.

## 2. Metas, não-metas, anti-metas

**Metas**
- Aba "Requisitos" no projeto (não geral), com lançamento um a um ou em lote (`;`).
- Tarefa liga a vários requisitos do mesmo projeto; cronograma e PDF mostram faixas ("RF04–06").
- Feriados nacionais calculados por ano, somados às pausas cadastradas em toda conta de dias úteis.
- Cronograma, fases, requisitos e os campos de cronograma da tarefa só com líder e gestão (front e back).

**Não-metas**
- Situação do requisito (atendido, pendente) ou % por requisito.
- Requisitos em projeto geral da área.
- Importar requisitos de Word/Excel (só colar texto).
- Feriados estaduais ou municipais automáticos (continuam cadastrados à mão).
- Mudar quem edita datas, título, responsáveis e conclusão da tarefa (a conclusão já passa por aprovação desde a 32a).

**Anti-metas**
- Dois requisitos com o mesmo código no projeto (corrida ao criar).
- Requisito ligado a tarefa sumir (exclusão) ou tarefa ligada a requisito de outro projeto.
- Membro conseguir mudar fase, "Pronto quando", horas, dependências ou requisitos de tarefa pela API, mesmo com a tela escondendo.
- Usar "·" nos textos; visual fora do design system "Konvex Jr".

## 3. Abordagens consideradas

- **A. Requisito a requisito (escolhida pelo usuário).** Tabelas `requisitos_projeto` e `tarefa_requisitos`; rotas para criar um ou vários, editar um, excluir um. O back gera o código dentro da transação com o projeto travado. Edição pequena por vez; exclusão de ligado = 409 simples.
- B. Lista inteira de uma vez, como as fases (`PUT` com `conhecidas`). Pesada com 30+ requisitos de texto longo e confusa para gerar código e barrar exclusão no meio da lista.
- C. JSONB no projeto. Descartada: o banco não garante a ligação com as tarefas.
- Feriados: cálculo no front (só ele usa pausas; o back só guarda). Sem migração nem rota.

## 4. Decisões do usuário (01/12)

1. Abordagem A.
2. Requisitos: criar, editar e excluir só líder e gestão (mesma regra das fases: `papelNoProjeto` = `lider` ou `gestao`); ler = quem abre o projeto completo.
3. Na aba Cronograma, abaixo do líder só consulta: sem "Nova fase", sem linha rápida, sem editar fase. Clicar na tarefa segue abrindo a ficha.
4. Opção A para a ficha da tarefa: **fase, "Pronto quando", horas estimadas, dependências e requisitos** só líder e gestão mudam (back barra). Datas, título, responsáveis e o resto seguem as regras atuais.
5. Feriados nacionais: lista fixa 1/1, 21/4, 1/5, 7/9, 12/10, 2/11, 15/11, 20/11, 25/12; móveis pela Páscoa: Carnaval (segunda e terça), Sexta-feira Santa, Corpus Christi. Mostrados em Configurações > Pausas, só leitura.
6. Tudo pode ser editado depois (fase, tarefa, requisito); requisito ligado só não se exclui.

## 5. Desenho

### 5.1 Dados (migração 036)

- `requisitos_projeto`: `codigo UUID PK`, `projeto_codigo UUID NOT NULL REFERENCES projetos ON DELETE CASCADE`, `tipo` (`RF` | `RNF` | `RN` | `AC`, CHECK), `numero INT NOT NULL CHECK (numero > 0)`, `texto TEXT NOT NULL` (não vazio, até 1000 caracteres), `criado_em`, `UNIQUE (projeto_codigo, tipo, numero)`, `UNIQUE (codigo, projeto_codigo)`.
- `tarefa_requisitos`: `tarefa_codigo`, `requisito_codigo`, `projeto_codigo`, PK `(tarefa_codigo, requisito_codigo)`; FK composta `(requisito_codigo, projeto_codigo) → requisitos_projeto (codigo, projeto_codigo)` **RESTRICT** (garante o "não se exclui" no banco); FK `(tarefa_codigo, projeto_codigo) → tarefas (codigo, projeto_codigo)` ON DELETE CASCADE (o builder confere se `tarefas` já tem esse UNIQUE; senão cria). Mesmo projeto garantido pelo banco.
- Código exibido = tipo + número com dois dígitos (`RF01`, `RF100`). Número novo = maior do tipo no projeto + 1 (excluir o maior libera o número).
- Lixeira: tarefa na lixeira mantém as ligações e **conta** para barrar a exclusão do requisito (a purga apaga a ligação pelo CASCADE).

### 5.2 Back

- Entidade `RequisitoProjeto` (validação de tipo e texto) + `RequisitoRepository` (interface, memória, banco, factories).
- Caso de uso `GerirRequisitos` (criar em lote; editar só o texto, porque o tipo é fixo depois de criado para o código não mudar; excluir). Criar trava o projeto (`FOR NO KEY UPDATE`, como as fases) e numera em sequência.
- Rotas: `GET /projetos/:codigo/requisitos` (acesso completo), `POST /projetos/:codigo/requisitos` com `{ tipo, textos: string[] }` (o front divide o `;`; o back recorta espaços, ignora vazios, 400 se nenhum), `PUT /projetos/:codigo/requisitos/:requisito` com `{ texto }`, `DELETE /projetos/:codigo/requisitos/:requisito` (409 `REQUISITO_EM_USO` com o número de tarefas). Escrita: líder ou gestão (403); geral = `PROJETO_GERAL_FIXO`.
- Tarefa: `requisitos: string[]` (códigos) no POST/PUT e na resposta; conferidos como do projeto (400 `REQUISITO_INVALIDO`); histórico registra mudança de requisitos (como dependências).
- Campos de cronograma (fase, prontoQuando, horasEstimadas, dependeDe, requisitos): no POST, quem não é líder nem gestão só manda vazio; no PUT, só quando o valor **muda** (lição da 24b) = 403 `CRONOGRAMA_SO_LIDER`. Front antigo que manda o mesmo valor segue passando. A trava vale em qualquer tela (ficha aberta pelo quadro, por Tarefas ou pelo cronograma), como o usuário escolheu na opção A. "Gestão" = `tarefas.gerirTodas` com acesso completo (`regrasTarefa.ts`); no front, `papel.organiza`.
- **Projeto geral da área fica isento da trava** (decisão do Claude: o geral não tem cronograma; sem isenção, o membro perderia "Pronto quando", horas e dependências em todas as tarefas da área). Requisitos continuam fora do geral.
- Migração 036 também: `UNIQUE (codigo, projeto_codigo)` em `tarefas` (para a FK composta) e o tipo de evento `requisitos` no CHECK `tarefa_eventos_tipo_valido`.
- Mensagens novas em `mensagensDeErro.ts`; swagger; guia de uso.

### 5.3 Front

- `src/lib/requisitos.js`: `dividirTexto(texto)` (`;` e quebras de linha), `codigoRequisito(r)`, `faixasRequisitos(lista)` → "RF04–06, RN01" (agrupa por tipo, números consecutivos viram faixa), ordenação por tipo (RF, RNF, RN, AC) e número. Testes em `test/`.
- `src/lib/feriados.js`: `pascoa(ano)` (algoritmo de Meeus), `feriadosNacionais(ano)` → `{ nome, tipo: 'feriado', inicio, fim, nacional: true }`, `comFeriadosNacionais(pausas, de, ate)` para os anos do intervalo, sem repetir dia já cadastrado. Usado no `montarCronograma` e onde mais as pausas entram. Testes com Páscoas conhecidas (2026: 05/04; 2027: 28/03).
- `services/requisitos.js`; aba "Requisitos" no projeto (ao lado de Quadro/Cronograma; não no geral): lista por tipo, "Novo requisito" (tipo + texto; texto com `;` vira vários, a janela mostra quantos serão criados), editar texto, excluir (botão some ou avisa se ligado). Membro vê a lista sem botões.
- Ficha da tarefa: campo Requisitos (multisseleção) junto dos campos de cronograma; esses campos ficam só leitura para quem não organiza.
- Cronograma: coluna "Req." nas linhas das tarefas com as faixas; sem "Nova fase", linha rápida e editar fase para quem não organiza (`papel.organiza`).
- PDF Detalhado: coluna Requisitos e a lista completa no fim. Visão geral: lista no fim (decisão do Claude: o cliente lê os requisitos; muda se o usuário discordar).
- Configurações > Pausas: bloco "Feriados nacionais de <ano>" só leitura, com o ano escolhível (atual e próximo).
- e2e `e2e/requisitos-33b.mjs`: líder cola texto com `;`, liga tarefa, tenta excluir ligado (aviso), PDF com a lista; membro vê sem botões e não mexe na fase pela ficha; feriado nacional aparece na grade; 375 px escuro. Levantamento de 52 telas.

## 6. Deixado ao builder

- Nomes exatos de arquivos, componentes e mensagens; texto dos rótulos.
- Layout da aba Requisitos e da coluna no PDF (design system Konvex Jr).
- Se a lista no PDF quebra por tipo com subtítulos.
- Limite de requisitos por lote (sugestão: 200).
