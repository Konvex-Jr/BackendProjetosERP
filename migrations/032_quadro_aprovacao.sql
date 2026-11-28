-- Sessão 32a: quadro como o Trello, aprovação de tarefas, cargos genéricos e área Projetos obrigatória.
-- Spec: docs/superpowers/specs/2026-11-27-tarefas-32a-design.md. Pode rodar de novo sem quebrar.

-- 1. Status e coluna "Em análise" (pedido de revisão).
ALTER TYPE status_tarefa ADD VALUE IF NOT EXISTS 'analise';

ALTER TABLE colunas_projeto DROP CONSTRAINT IF EXISTS colunas_projeto_papel_check;
ALTER TABLE colunas_projeto ADD CONSTRAINT colunas_projeto_papel_check
    CHECK (papel IN ('entrada', 'meio', 'analise', 'concluida'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_colunas_projeto_analise ON colunas_projeto (projeto_codigo) WHERE papel = 'analise';

-- Projeto sem coluna de análise: a concluída e as que vêm depois dela (quadros antigos podiam ter coluna comum
-- depois da concluída) andam uma casa, e "Em análise" entra no lugar da concluída, logo antes dela.
WITH sem AS (
    SELECT c.projeto_codigo, c.ordem
      FROM colunas_projeto c
     WHERE c.papel = 'concluida'
       AND NOT EXISTS (SELECT 1 FROM colunas_projeto a WHERE a.projeto_codigo = c.projeto_codigo AND a.papel = 'analise')
), movidas AS (
    UPDATE colunas_projeto c SET ordem = c.ordem + 1
      FROM sem WHERE c.projeto_codigo = sem.projeto_codigo AND c.ordem >= sem.ordem
    RETURNING c.projeto_codigo
)
INSERT INTO colunas_projeto (projeto_codigo, nome, cor, ordem, papel)
SELECT sem.projeto_codigo,
       -- Nome único por projeto (sem diferenciar maiúsculas): se "Em análise" já existe como coluna comum, numera.
       CASE WHEN EXISTS (SELECT 1 FROM colunas_projeto x WHERE x.projeto_codigo = sem.projeto_codigo AND lower(x.nome) = 'em análise')
            THEN 'Em análise (revisão)' ELSE 'Em análise' END,
       'amarelo', sem.ordem, 'analise'
  FROM sem;

-- 2. Ordem manual dos cartões dentro da coluna.
ALTER TABLE tarefas ADD COLUMN IF NOT EXISTS posicao INTEGER NOT NULL DEFAULT 0;
WITH numeradas AS (
    SELECT codigo, row_number() OVER (PARTITION BY coluna_codigo ORDER BY data_fim, prioridade, codigo) - 1 AS pos
      FROM tarefas
)
UPDATE tarefas t SET posicao = n.pos FROM numeradas n
 WHERE t.codigo = n.codigo
   -- Só numera da primeira vez (todas ainda em 0); rodar de novo não desfaz a ordem manual.
   AND NOT EXISTS (SELECT 1 FROM tarefas x WHERE x.posicao <> 0);
CREATE INDEX IF NOT EXISTS idx_tarefas_coluna_posicao ON tarefas (coluna_codigo, posicao);

-- 3. Avisos da aprovação.
ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check;
ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN (
    'tarefa_recebida', 'capacitacao_nova', 'tarefa_para_aprovar', 'tarefa_aprovada', 'tarefa_devolvida'));

-- 4. Área obrigatória (todos estão em Projetos ou numa subárea dela).
ALTER TABLE areas ADD COLUMN IF NOT EXISTS obrigatoria BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS areas_uma_obrigatoria ON areas ((obrigatoria)) WHERE obrigatoria;

DO $$
DECLARE
    candidatas INT;
BEGIN
    IF EXISTS (SELECT 1 FROM areas WHERE obrigatoria) THEN
        RETURN;
    END IF;
    SELECT count(*) INTO candidatas FROM areas WHERE ativa AND lower(trim(nome)) = 'projetos';
    IF candidatas = 1 THEN
        UPDATE areas SET obrigatoria = TRUE WHERE ativa AND lower(trim(nome)) = 'projetos';
    ELSIF candidatas > 1 THEN
        RAISE EXCEPTION 'Migração 032: precisa de exatamente uma área ativa chamada "Projetos" (encontradas: %). Acerte em Configurações antes de publicar.',
            candidatas;
    ELSIF EXISTS (SELECT 1 FROM usuarios) THEN
        -- Banco com pessoas e sem a área (instalações antigas, dados de teste): cria. Produção confere antes (PUBLICACAO.md).
        INSERT INTO areas (nome, obrigatoria) VALUES ('Projetos', TRUE);
    END IF;
END $$;

-- 5. Cargos genéricos: Presidente (1), Diretor (2), Gerente (3), Assessor (4). O cargo fica no período: "Gerente" em
--    Marketing é o gerente de Marketing. Os cargos atuais de posição 2 a 4 são juntados no genérico da mesma posição.
DO $$
DECLARE
    nivel RECORD;
    alvo UUID;
    todas TEXT[] := ARRAY[
        'pessoas.ver', 'pessoas.gerir', 'projetos.ver', 'projetos.abrirDaArea', 'projetos.abrirTodos', 'projetos.editar',
        'projetos.excluir', 'projetos.liderar', 'clientes.ver', 'tarefas.ver', 'tarefas.gerirTodas', 'tarefas.aprovar',
        'agenda.ver', 'agenda.gerirTodas', 'reunioes.criar', 'capacitacoes.ver', 'capacitacoes.gerir',
        'capacitacoes.presenca', 'biblioteca.usar', 'biblioteca.verTodos', 'biblioteca.gerir', 'estrategia.ver',
        'precificacao.simular', 'gestao.visoes', 'areas.liderarTodas', 'configuracoes.ver', 'config.estrutura',
        'config.dificuldade', 'config.precificacao', 'permissoes.gerir'];
    so_diretoria TEXT[] := ARRAY[
        'projetos.abrirTodos', 'projetos.excluir', 'clientes.ver', 'areas.liderarTodas', 'configuracoes.ver',
        'config.estrutura', 'config.dificuldade', 'config.precificacao', 'permissoes.gerir'];
    assessor TEXT[] := ARRAY[
        'projetos.ver', 'projetos.liderar', 'tarefas.ver', 'agenda.ver', 'reunioes.criar', 'capacitacoes.ver',
        'biblioteca.usar'];
BEGIN
    FOR nivel IN SELECT * FROM (VALUES (2, 'Diretor', TRUE), (3, 'Gerente', TRUE), (4, 'Assessor', FALSE)) AS v (posicao, nome, lidera) LOOP
        SELECT codigo INTO alvo FROM cargos WHERE lower(trim(nome)) = lower(nivel.nome);
        -- Banco novo (sem pessoas nem cargos desse nível): nada a juntar; os cargos nascem pela tela ou pelo seedAdmin.
        IF alvo IS NULL AND NOT EXISTS (SELECT 1 FROM cargos WHERE posicao = nivel.posicao)
           AND NOT EXISTS (SELECT 1 FROM usuarios) THEN
            CONTINUE;
        END IF;
        IF alvo IS NULL THEN
            INSERT INTO cargos (nome, posicao, lidera_area, teto_semanal_horas)
            VALUES (nivel.nome, nivel.posicao, nivel.lidera,
                    COALESCE((SELECT max(teto_semanal_horas) FROM cargos WHERE ativo AND posicao = nivel.posicao), 10))
            RETURNING codigo INTO alvo;
        ELSE
            UPDATE cargos SET posicao = nivel.posicao, lidera_area = nivel.lidera, ativo = TRUE,
                   teto_semanal_horas = GREATEST(teto_semanal_horas,
                       COALESCE((SELECT max(c.teto_semanal_horas) FROM cargos c WHERE c.ativo AND c.posicao = nivel.posicao), 0))
             WHERE codigo = alvo;
        END IF;

        -- Só mexe quando há o que juntar (rodar de novo não reescreve as permissões que o presidente ajustou).
        IF EXISTS (SELECT 1 FROM cargos WHERE posicao = nivel.posicao AND codigo <> alvo AND ativo)
           OR NOT EXISTS (SELECT 1 FROM cargo_permissoes WHERE cargo_codigo = alvo) THEN
            UPDATE periodos_area p SET cargo_codigo = alvo
              FROM cargos c
             WHERE p.cargo_codigo = c.codigo AND c.posicao = nivel.posicao AND c.codigo <> alvo;
            UPDATE cargos SET ativo = FALSE WHERE posicao = nivel.posicao AND codigo <> alvo;
            DELETE FROM cargo_permissoes WHERE cargo_codigo = alvo;
            INSERT INTO cargo_permissoes (cargo_codigo, permissao)
            SELECT alvo, p
              FROM unnest(CASE nivel.posicao
                              WHEN 2 THEN todas
                              WHEN 3 THEN ARRAY(SELECT x FROM unnest(todas) x WHERE x <> ALL (so_diretoria))
                              ELSE assessor END) AS p;
        END IF;
    END LOOP;
END $$;

-- O presidente pode tudo; a permissão nova entra na lista dele para a grade mostrar marcada.
INSERT INTO cargo_permissoes (cargo_codigo, permissao)
SELECT codigo, 'tarefas.aprovar' FROM cargos WHERE posicao = 1
ON CONFLICT DO NOTHING;

-- 6. Quem está na EJ e não tem período aberto em Projetos nem numa subárea ganha período de Assessor em Projetos.
WITH RECURSIVE arvore AS (
    SELECT codigo FROM areas WHERE obrigatoria
    UNION
    SELECT a.codigo FROM areas a JOIN arvore ON a.area_pai_codigo = arvore.codigo
)
INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio)
SELECT u.codigo,
       (SELECT codigo FROM areas WHERE obrigatoria),
       (SELECT codigo FROM cargos WHERE ativo AND posicao = 4 AND lower(nome) = 'assessor'),
       -- O período não pode começar no futuro nem colidir com um encerrado: começa na entrada, ou hoje.
       CASE WHEN u.data_entrada IS NOT NULL AND u.data_entrada <= current_date
                 AND NOT EXISTS (SELECT 1 FROM periodos_area x WHERE x.usuario_codigo = u.codigo
                                    AND x.area_codigo = (SELECT codigo FROM areas WHERE obrigatoria)
                                    AND COALESCE(x.fim, 'infinity') > u.data_entrada)
            THEN u.data_entrada ELSE current_date END
  FROM usuarios u
 WHERE u.status::text IN ('ativo', 'trainee')
   AND EXISTS (SELECT 1 FROM areas WHERE obrigatoria)
   AND NOT EXISTS (SELECT 1 FROM periodos_area p WHERE p.usuario_codigo = u.codigo AND p.fim IS NULL
                      AND p.area_codigo IN (SELECT codigo FROM arvore));
