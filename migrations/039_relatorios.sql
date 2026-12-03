-- Sessão 35a: relatórios de contribuição, alocação e resumo.
-- 1) Permissões novas: relatorios.verTodos (quem já abre todos os projetos) e relatorios.verDaArea (quem já vê
--    Relatórios). O presidente confere a grade depois da publicação.
-- 2) Histórico de liderança dos projetos: até aqui só existia o líder atual (projetos.lider_codigo).

INSERT INTO cargo_permissoes (cargo_codigo, permissao)
SELECT DISTINCT cargo_codigo, 'relatorios.verTodos' FROM cargo_permissoes WHERE permissao = 'projetos.abrirTodos'
ON CONFLICT DO NOTHING;

INSERT INTO cargo_permissoes (cargo_codigo, permissao)
SELECT DISTINCT cargo_codigo, 'relatorios.verDaArea' FROM cargo_permissoes WHERE permissao = 'estrategia.ver'
ON CONFLICT DO NOTHING;

INSERT INTO conjunto_permissoes (conjunto, permissao)
SELECT DISTINCT conjunto, 'relatorios.verTodos' FROM conjunto_permissoes WHERE permissao = 'projetos.abrirTodos'
ON CONFLICT DO NOTHING;

INSERT INTO conjunto_permissoes (conjunto, permissao)
SELECT DISTINCT conjunto, 'relatorios.verDaArea' FROM conjunto_permissoes WHERE permissao = 'estrategia.ver'
ON CONFLICT DO NOTHING;

-- Fim exclusivo (como a troca de cargo da 32a): quem liderou de 01/03 até a troca em 10/03 tem fim = 10/03.
CREATE TABLE liderancas_projeto (
    codigo UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    projeto_codigo UUID NOT NULL REFERENCES projetos(codigo) ON DELETE CASCADE,
    usuario_codigo UUID NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    inicio DATE NOT NULL,
    fim DATE NULL,
    CONSTRAINT liderancas_fim_depois_do_inicio CHECK (fim IS NULL OR fim > inicio)
);
CREATE UNIQUE INDEX liderancas_uma_aberta ON liderancas_projeto (projeto_codigo) WHERE fim IS NULL;
CREATE INDEX idx_liderancas_usuario ON liderancas_projeto (usuario_codigo);

-- Carga: o líder atual desde o início do projeto (quem liderou antes de uma troca não é conhecido).
INSERT INTO liderancas_projeto (projeto_codigo, usuario_codigo, inicio)
SELECT codigo, lider_codigo, data_inicio FROM projetos WHERE lider_codigo IS NOT NULL AND NOT geral_da_area;
