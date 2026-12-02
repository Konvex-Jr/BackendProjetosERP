-- Sessão 34a: data de nascimento com parabéns diário e pedido de período pela própria pessoa.
-- Spec: docs/superpowers/specs/2026-12-02-aniversario-historico-34a-design.md
-- Só acrescenta; pode rodar de novo sem quebrar.

-- 1. Nascimento (obrigatório pela tela, não pelo banco: quem já existe preenche ao entrar) e o dia em que a
-- pessoa viu a tela de parabéns pela última vez.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nascimento DATE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS parabens_visto_em DATE;

-- 2. Pedido de período passado. Fica fora de periodos_area de propósito: nada que lê períodos (permissões, equipe
-- do projeto geral, liderança, cargo exibido) enxerga um pedido. Aprovar cria o período real e guarda o código.
CREATE TABLE IF NOT EXISTS pedidos_periodo (
    codigo UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_codigo UUID NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    area_codigo UUID NOT NULL REFERENCES areas(codigo) ON DELETE RESTRICT,
    cargo_codigo UUID REFERENCES cargos(codigo) ON DELETE RESTRICT,
    inicio DATE NOT NULL,
    fim DATE NOT NULL,
    situacao VARCHAR(10) NOT NULL DEFAULT 'pendente'
        CONSTRAINT pedidos_periodo_situacao_valida CHECK (situacao IN ('pendente', 'aprovado', 'recusado')),
    motivo_recusa TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    decidido_por UUID REFERENCES usuarios(codigo) ON DELETE SET NULL,
    decidido_em TIMESTAMPTZ,
    periodo_codigo UUID REFERENCES periodos_area(codigo) ON DELETE SET NULL,
    CONSTRAINT pedidos_periodo_fim_depois_do_inicio CHECK (fim > inicio)
);
CREATE INDEX IF NOT EXISTS idx_pedidos_periodo_usuario ON pedidos_periodo(usuario_codigo);

-- 3. Avisos do pedido: somem com ele. Os tipos de período não geram e-mail (emails_pendentes segue como está).
ALTER TABLE avisos ADD COLUMN IF NOT EXISTS pedido_codigo UUID REFERENCES pedidos_periodo(codigo) ON DELETE CASCADE;
ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check;
ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN (
    'tarefa_recebida', 'capacitacao_nova', 'tarefa_para_aprovar', 'tarefa_aprovada', 'tarefa_devolvida',
    'periodo_para_aprovar', 'periodo_aprovado', 'periodo_recusado'));
CREATE INDEX IF NOT EXISTS idx_avisos_pedido ON avisos(pedido_codigo) WHERE pedido_codigo IS NOT NULL;
