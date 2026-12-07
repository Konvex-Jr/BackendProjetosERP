-- Sessão 29b: ajuda do Dash e caixa de sugestões.
-- 1) Chaves de ajuda que cada pessoa já viu (boas-vindas, passeio de cada tela, passeios desligados).
-- 2) Sugestões e problemas enviados pelo Dash; a diretoria lê. O nome de quem mandou é copiado no envio
--    para a lista seguir mostrando quem saiu ou foi excluído.
-- 3) Permissão nova sugestoes.ver a quem já vê Configurações (presidente e diretores, pelo padrão).

CREATE TABLE ajuda_vistas (
    usuario_codigo UUID NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    chave TEXT NOT NULL CONSTRAINT ajuda_vistas_chave_valida CHECK (chave ~ '^[a-z0-9:-]{1,60}$'),
    visto_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario_codigo, chave)
);

CREATE TABLE sugestoes (
    codigo UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_codigo UUID NULL REFERENCES usuarios(codigo) ON DELETE SET NULL,
    autor_nome TEXT NOT NULL,
    tipo TEXT NOT NULL CONSTRAINT sugestoes_tipo_valido CHECK (tipo IN ('problema', 'melhoria')),
    texto TEXT NOT NULL CONSTRAINT sugestoes_texto_valido CHECK (length(btrim(texto)) BETWEEN 1 AND 2000),
    tela TEXT NOT NULL DEFAULT '' CONSTRAINT sugestoes_tela_valida CHECK (length(tela) <= 200),
    criada_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sugestoes_usuario_criada ON sugestoes (usuario_codigo, criada_em);

INSERT INTO cargo_permissoes (cargo_codigo, permissao)
SELECT DISTINCT cargo_codigo, 'sugestoes.ver' FROM cargo_permissoes WHERE permissao = 'configuracoes.ver'
ON CONFLICT DO NOTHING;

INSERT INTO conjunto_permissoes (conjunto, permissao)
SELECT DISTINCT conjunto, 'sugestoes.ver' FROM conjunto_permissoes WHERE permissao = 'configuracoes.ver'
ON CONFLICT DO NOTHING;
