-- Sessão 32b: histórico das tarefas, lixeira de 7 dias e fim da dificuldade/teto (ocupação vira contagem).
-- Spec: docs/superpowers/specs/2026-11-28-tarefas-32b-design.md

-- 1. Histórico. O evento sobrevive à tarefa (SET NULL) e ao projeto (sem FK), com cópia do projeto e do título:
--    os números do passado não mudam quando algo é apagado de vez.
CREATE TABLE tarefa_eventos (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarefa_codigo uuid NULL REFERENCES tarefas(codigo) ON DELETE SET NULL,
    projeto_codigo uuid NOT NULL,
    titulo varchar(200) NOT NULL,
    tipo text NOT NULL CONSTRAINT tarefa_eventos_tipo_valido CHECK (tipo IN (
        'criada', 'movida', 'enviada_analise', 'aprovada', 'devolvida', 'concluida', 'reaberta', 'prazo',
        'responsaveis', 'conclusao_corrigida', 'titulo', 'descricao', 'checklist', 'comentario', 'excluida', 'restaurada'
    )),
    autor_codigo uuid NULL REFERENCES usuarios(codigo) ON DELETE SET NULL,
    em timestamptz NOT NULL DEFAULT now(),
    dados jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_tarefa_eventos_tarefa ON tarefa_eventos (tarefa_codigo, em);
CREATE INDEX idx_tarefa_eventos_em ON tarefa_eventos (em);

-- Carga do passado conhecido: criada (no início; tarefas não tem data de criação) e concluída.
INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo, autor_codigo, em)
SELECT codigo, projeto_codigo, titulo, 'criada', criada_por_codigo, data_inicio::timestamp AT TIME ZONE 'America/Sao_Paulo'
FROM tarefas;

INSERT INTO tarefa_eventos (tarefa_codigo, projeto_codigo, titulo, tipo, autor_codigo, em)
SELECT codigo, projeto_codigo, titulo, 'concluida', NULL, data_conclusao::timestamp AT TIME ZONE 'America/Sao_Paulo'
FROM tarefas
WHERE status = 'concluida' AND data_conclusao IS NOT NULL;

-- 2. Lixeira.
ALTER TABLE tarefas ADD COLUMN excluida_em timestamptz NULL;
ALTER TABLE tarefas ADD COLUMN excluida_por uuid NULL REFERENCES usuarios(codigo) ON DELETE SET NULL;
CREATE INDEX idx_tarefas_lixeira ON tarefas (excluida_em) WHERE excluida_em IS NOT NULL;

-- 3. Fim da dificuldade, das horas por dificuldade e do teto semanal.
ALTER TABLE tarefas DROP COLUMN dificuldade;
DROP TABLE horas_dificuldade;
ALTER TABLE cargos DROP COLUMN teto_semanal_horas;
DELETE FROM cargo_permissoes WHERE permissao = 'config.dificuldade';
DELETE FROM conjunto_permissoes WHERE permissao = 'config.dificuldade';
