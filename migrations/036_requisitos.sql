-- Sessão 33b: requisitos do projeto (RF, RNF, RN, AC) ligados às tarefas.
-- Spec: docs/superpowers/specs/2026-12-01-requisitos-33b-design.md

-- 1. Chave composta da tarefa com o projeto, para a ligação garantir o mesmo projeto.
ALTER TABLE tarefas ADD CONSTRAINT tarefas_codigo_projeto_unico UNIQUE (codigo, projeto_codigo);

-- 2. Requisitos: código exibido = tipo + número (RF01). O número continua do maior do tipo no projeto.
CREATE TABLE requisitos_projeto (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    projeto_codigo uuid NOT NULL REFERENCES projetos(codigo) ON DELETE CASCADE,
    tipo text NOT NULL CONSTRAINT requisitos_projeto_tipo_valido CHECK (tipo IN ('RF', 'RNF', 'RN', 'AC')),
    numero int NOT NULL CONSTRAINT requisitos_projeto_numero_positivo CHECK (numero > 0),
    texto varchar(1000) NOT NULL CONSTRAINT requisitos_projeto_texto_preenchido CHECK (btrim(texto) <> ''),
    criado_em timestamptz NOT NULL DEFAULT now(),
    UNIQUE (projeto_codigo, tipo, numero),
    UNIQUE (codigo, projeto_codigo)
);

-- 3. Ligação tarefa x requisito, sempre do mesmo projeto. Requisito ligado não se apaga (sem ação = RESTRICT);
-- apagar a tarefa (purga da lixeira, exclusão do projeto) solta a ligação.
CREATE TABLE tarefa_requisitos (
    tarefa_codigo uuid NOT NULL,
    requisito_codigo uuid NOT NULL,
    projeto_codigo uuid NOT NULL,
    PRIMARY KEY (tarefa_codigo, requisito_codigo),
    CONSTRAINT tarefa_requisitos_requisito_do_projeto
        FOREIGN KEY (requisito_codigo, projeto_codigo) REFERENCES requisitos_projeto (codigo, projeto_codigo),
    CONSTRAINT tarefa_requisitos_tarefa_do_projeto
        FOREIGN KEY (tarefa_codigo, projeto_codigo) REFERENCES tarefas (codigo, projeto_codigo) ON DELETE CASCADE
);
CREATE INDEX idx_tarefa_requisitos_requisito ON tarefa_requisitos (requisito_codigo);

-- 4. Histórico: tipos da 035 e o de requisitos.
ALTER TABLE tarefa_eventos DROP CONSTRAINT tarefa_eventos_tipo_valido;
ALTER TABLE tarefa_eventos ADD CONSTRAINT tarefa_eventos_tipo_valido CHECK (tipo IN (
    'criada', 'movida', 'enviada_analise', 'aprovada', 'devolvida', 'concluida', 'reaberta', 'prazo',
    'responsaveis', 'conclusao_corrigida', 'titulo', 'descricao', 'checklist', 'comentario', 'excluida', 'restaurada',
    'fase', 'pronto_quando', 'horas', 'dependencias', 'requisitos'
));
