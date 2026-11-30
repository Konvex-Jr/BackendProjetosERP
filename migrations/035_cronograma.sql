-- Sessão 33a: cronograma do projeto (fases, pausas e feriados da Konvex, várias dependências por tarefa,
-- "pronto quando" e horas estimadas). A prioridade da tarefa sai (o dado é descartado).
-- Spec: docs/superpowers/specs/2026-11-30-cronograma-33-design.md

-- 1. Fases do projeto (mesmo padrão de colunas_projeto, 015).
CREATE TABLE fases_projeto (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    projeto_codigo uuid NOT NULL REFERENCES projetos(codigo) ON DELETE CASCADE,
    nome varchar(80) NOT NULL CONSTRAINT fases_projeto_nome_preenchido CHECK (btrim(nome) <> ''),
    entrega text NULL,
    cor varchar(9) NOT NULL,
    ordem int NOT NULL,
    UNIQUE (codigo, projeto_codigo)
);
CREATE UNIQUE INDEX idx_fases_projeto_nome ON fases_projeto (projeto_codigo, lower(nome));

-- 2. Pausas e feriados da Konvex inteira (fim inclusivo).
CREATE TABLE pausas_konvex (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome varchar(80) NOT NULL CONSTRAINT pausas_konvex_nome_preenchido CHECK (btrim(nome) <> ''),
    tipo text NOT NULL CONSTRAINT pausas_konvex_tipo_valido CHECK (tipo IN ('feriado', 'pausa')),
    inicio date NOT NULL,
    fim date NOT NULL,
    CONSTRAINT pausas_konvex_periodo_valido CHECK (fim >= inicio)
);

-- 3. Várias dependências por tarefa. Mesmo projeto e sem ciclo: conferidos no caso de uso.
CREATE TABLE tarefa_dependencias (
    tarefa_codigo uuid NOT NULL REFERENCES tarefas(codigo) ON DELETE CASCADE,
    depende_de_codigo uuid NOT NULL REFERENCES tarefas(codigo) ON DELETE CASCADE,
    PRIMARY KEY (tarefa_codigo, depende_de_codigo),
    CONSTRAINT tarefa_dependencias_nao_propria CHECK (tarefa_codigo <> depende_de_codigo)
);
CREATE INDEX idx_tarefa_dependencias_predecessora ON tarefa_dependencias (depende_de_codigo);

INSERT INTO tarefa_dependencias (tarefa_codigo, depende_de_codigo)
SELECT codigo, depende_de_codigo FROM tarefas
WHERE depende_de_codigo IS NOT NULL AND depende_de_codigo <> codigo;

ALTER TABLE tarefas DROP COLUMN depende_de_codigo;

-- 4. Campos do cronograma na tarefa. Sem ação na chave da fase: o caso de uso solta as tarefas antes de apagá-la.
ALTER TABLE tarefas ADD COLUMN fase_codigo uuid NULL;
ALTER TABLE tarefas ADD COLUMN pronto_quando varchar(300) NULL;
ALTER TABLE tarefas ADD COLUMN horas_estimadas numeric(6, 1) NULL CONSTRAINT tarefas_horas_positivas CHECK (horas_estimadas > 0);
ALTER TABLE tarefas ADD CONSTRAINT tarefas_fase_do_projeto
    FOREIGN KEY (fase_codigo, projeto_codigo) REFERENCES fases_projeto (codigo, projeto_codigo);
CREATE INDEX idx_tarefas_fase ON tarefas (fase_codigo, projeto_codigo);

-- 5. Fim da prioridade da tarefa (a do projeto, prioridade_projeto, continua).
ALTER TABLE tarefas DROP COLUMN prioridade;
DROP TYPE prioridade_tarefa;

-- 6. Histórico: tipos de 033 e os do cronograma.
ALTER TABLE tarefa_eventos DROP CONSTRAINT tarefa_eventos_tipo_valido;
ALTER TABLE tarefa_eventos ADD CONSTRAINT tarefa_eventos_tipo_valido CHECK (tipo IN (
    'criada', 'movida', 'enviada_analise', 'aprovada', 'devolvida', 'concluida', 'reaberta', 'prazo',
    'responsaveis', 'conclusao_corrigida', 'titulo', 'descricao', 'checklist', 'comentario', 'excluida', 'restaurada',
    'fase', 'pronto_quando', 'horas', 'dependencias'
));
