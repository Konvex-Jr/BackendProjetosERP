-- Sessão 37: cada pessoa tem uma área e um cargo atuais. periodos_area vira histórico interno com no máximo um
-- período aberto por pessoa; some o fluxo de pedidos de período; nasce a permissão projetos.participar.
-- Voltar = restaurar o pg_dump feito antes do deploy.

DO $$
DECLARE
    hoje DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    area_obr UUID;
    assessor UUID;
    pessoa RECORD;
    escolhido RECORD;
BEGIN
    SELECT codigo INTO area_obr FROM areas WHERE obrigatoria AND ativa;
    SELECT codigo INTO assessor FROM cargos WHERE ativo AND posicao = 4 AND lower(trim(nome)) = 'assessor' ORDER BY nome LIMIT 1;

    IF EXISTS (SELECT 1 FROM usuarios WHERE status::text IN ('ativo', 'trainee')) THEN
        IF assessor IS NULL THEN
            RAISE EXCEPTION 'Migração 042: cargo Assessor (posição 4) não encontrado';
        END IF;
        IF area_obr IS NULL THEN
            RAISE EXCEPTION 'Migração 042: área obrigatória (Projetos) não encontrada';
        END IF;
    END IF;

    CREATE TEMPORARY TABLE arvore_042 ON COMMIT DROP AS
    WITH RECURSIVE arvore AS (
        SELECT codigo FROM areas WHERE codigo = area_obr
        UNION
        SELECT a.codigo FROM areas a JOIN arvore ON a.area_pai_codigo = arvore.codigo
    )
    SELECT codigo FROM arvore;

    FOR pessoa IN SELECT codigo FROM usuarios WHERE status::text IN ('ativo', 'trainee') LOOP
        SELECT p.codigo, p.area_codigo, p.cargo_codigo, p.inicio,
               c.posicao IS NOT NULL AND (c.posicao = 1
                   OR (c.posicao = 2 AND EXISTS (SELECT 1 FROM arvore_042 t WHERE t.codigo = p.area_codigo))
                   OR c.nome ILIKE 'Gerente%' OR c.codigo = assessor) AS mantem
          INTO escolhido
          FROM periodos_area p
          LEFT JOIN cargos c ON c.codigo = p.cargo_codigo
         WHERE p.usuario_codigo = pessoa.codigo AND (p.fim IS NULL OR p.fim > hoje) AND p.inicio <= hoje
         ORDER BY CASE
                      WHEN c.posicao = 1 THEN 1
                      WHEN c.posicao = 2 AND EXISTS (SELECT 1 FROM arvore_042 t WHERE t.codigo = p.area_codigo) THEN 2
                      WHEN c.nome ILIKE 'Gerente%' THEN 3
                      ELSE 4
                  END,
                  c.posicao NULLS LAST,
                  EXISTS (SELECT 1 FROM arvore_042 t WHERE t.codigo = p.area_codigo),
                  p.inicio
         LIMIT 1;

        -- Os demais abertos saem primeiro (libera o dia para o novo período na mesma área). Início no futuro nunca fica.
        DELETE FROM periodos_area
         WHERE usuario_codigo = pessoa.codigo AND codigo IS DISTINCT FROM escolhido.codigo AND (fim IS NULL OR fim > hoje) AND inicio >= hoje;
        UPDATE periodos_area SET fim = hoje
         WHERE usuario_codigo = pessoa.codigo AND codigo IS DISTINCT FROM escolhido.codigo AND (fim IS NULL OR fim > hoje);

        IF escolhido.codigo IS NULL THEN
            INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio)
            VALUES (pessoa.codigo, area_obr, assessor, hoje);
            CONTINUE;
        END IF;

        IF escolhido.mantem THEN
            UPDATE periodos_area SET fim = NULL WHERE codigo = escolhido.codigo;
        ELSIF escolhido.inicio >= hoje THEN
            UPDATE periodos_area SET cargo_codigo = assessor, fim = NULL WHERE codigo = escolhido.codigo;
        ELSE
            UPDATE periodos_area SET fim = hoje WHERE codigo = escolhido.codigo;
            INSERT INTO periodos_area (usuario_codigo, area_codigo, cargo_codigo, inicio)
            VALUES (pessoa.codigo, escolhido.area_codigo, assessor, hoje);
        END IF;
    END LOOP;

    -- Quem não está na EJ não ganha período novo; só não pode ficar com período aberto.
    DELETE FROM periodos_area p USING usuarios u
     WHERE u.codigo = p.usuario_codigo AND u.status::text NOT IN ('ativo', 'trainee') AND p.fim IS NULL AND p.inicio >= hoje;
    UPDATE periodos_area p SET fim = hoje FROM usuarios u
     WHERE u.codigo = p.usuario_codigo AND u.status::text NOT IN ('ativo', 'trainee') AND p.fim IS NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS periodos_area_um_aberto ON periodos_area (usuario_codigo) WHERE fim IS NULL;
ALTER TABLE periodos_area DROP CONSTRAINT IF EXISTS periodos_area_aberto_com_cargo;
ALTER TABLE periodos_area ADD CONSTRAINT periodos_area_aberto_com_cargo CHECK (fim IS NOT NULL OR cargo_codigo IS NOT NULL);

-- Permissão nova: quem tem projetos.participar e é de outra área aparece em Projetos como Assessor.
INSERT INTO cargo_permissoes (cargo_codigo, permissao)
SELECT codigo, 'projetos.participar' FROM cargos
ON CONFLICT DO NOTHING;
INSERT INTO conjunto_permissoes (conjunto, permissao)
VALUES ('sem_cargo', 'projetos.participar'), ('trainee', 'projetos.participar')
ON CONFLICT DO NOTHING;

-- Fim dos pedidos de período (sessão 34a).
DELETE FROM avisos WHERE tipo IN ('periodo_para_aprovar', 'periodo_aprovado', 'periodo_recusado');
ALTER TABLE avisos DROP COLUMN IF EXISTS pedido_codigo;
ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check;
ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN (
    'tarefa_recebida', 'capacitacao_nova', 'tarefa_para_aprovar', 'tarefa_aprovada', 'tarefa_devolvida'));
DROP TABLE IF EXISTS pedidos_periodo;
