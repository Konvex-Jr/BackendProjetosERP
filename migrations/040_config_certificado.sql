-- Sessão 36: certificado por projeto com assinatura eletrônica.
-- Ao concluir o projeto nasce um lote; o presidente assina (senha), os certificados ficam congelados e o professor
-- orientador assina por um link com código enviado ao e-mail dele. Só depois a pessoa baixa.

-- Professor orientador (linha única, id = 1). O presidente é quem tem o cargo de posição 1 no momento.
CREATE TABLE config_certificado (
    id smallint PRIMARY KEY CHECK (id = 1),
    orientador_nome text NOT NULL DEFAULT '',
    orientador_email text NOT NULL DEFAULT ''
);
INSERT INTO config_certificado (id) VALUES (1);

CREATE TABLE lotes_certificado (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Os certificados sobrevivem à exclusão do projeto (a validação continua): nome copiado.
    projeto_codigo uuid NULL REFERENCES projetos(codigo) ON DELETE SET NULL,
    projeto_nome text NOT NULL,
    situacao text NOT NULL CONSTRAINT lotes_certificado_situacao_valida
        CHECK (situacao IN ('aguardando_presidente', 'aguardando_orientador', 'assinado', 'cancelado')),
    criado_em timestamptz NOT NULL DEFAULT now(),
    presidente_codigo uuid NULL REFERENCES usuarios(codigo) ON DELETE SET NULL,
    presidente_nome text NULL,
    presidente_em timestamptz NULL,
    presidente_ip text NULL,
    orientador_nome text NULL,
    orientador_email text NULL,
    orientador_em timestamptz NULL,
    orientador_ip text NULL,
    -- Link do professor: só o hash do token (32 bytes aleatórios).
    token_hash text NULL UNIQUE,
    token_expira timestamptz NULL,
    -- Código de 6 dígitos enviado ao e-mail do professor: só o hash.
    codigo_hash text NULL,
    codigo_expira timestamptz NULL,
    codigo_pedido_em timestamptz NULL,
    codigo_erros int NOT NULL DEFAULT 0,
    -- Códigos pedidos neste link (até 10; reenviar zera): limita quem tenta adivinhar com o link vazado.
    codigo_pedidos int NOT NULL DEFAULT 0
);
-- Um lote em andamento ou assinado por projeto.
CREATE UNIQUE INDEX lotes_certificado_um_por_projeto ON lotes_certificado (projeto_codigo) WHERE situacao <> 'cancelado';

CREATE TABLE certificados (
    codigo uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lote_codigo uuid NOT NULL REFERENCES lotes_certificado(codigo) ON DELETE CASCADE,
    usuario_codigo uuid NULL REFERENCES usuarios(codigo) ON DELETE SET NULL,
    pessoa_nome text NOT NULL,
    projeto_nome text NOT NULL,
    classe text NULL,
    inicio date NOT NULL,
    fim date NOT NULL,
    horas numeric(7, 1) NOT NULL,
    tarefas_concluidas int NOT NULL,
    tarefas_sem_horas int NOT NULL,
    destaques jsonb NOT NULL DEFAULT '[]',
    validacao text NOT NULL UNIQUE,
    hash text NOT NULL,
    UNIQUE (lote_codigo, usuario_codigo)
);
CREATE INDEX certificados_usuario ON certificados (usuario_codigo);

-- Projetos já concluídos antes desta sessão: um lote esperando o presidente, que assina ou descarta.
INSERT INTO lotes_certificado (projeto_codigo, projeto_nome, situacao)
SELECT p.codigo, p.nome, 'aguardando_presidente' FROM projetos p
WHERE p.status = 'concluido' AND NOT p.geral_da_area
  AND EXISTS (SELECT 1 FROM projeto_membros m WHERE m.projeto_codigo = p.codigo)
  -- Só projetos com horas estimadas (existem desde a 035): os mais antigos dariam certificados com 0 horas.
  -- Para esses, o líder preenche as horas, reabre e conclui de novo.
  AND EXISTS (SELECT 1 FROM tarefas t WHERE t.projeto_codigo = p.codigo AND t.status = 'concluida'
              AND t.excluida_em IS NULL AND t.horas_estimadas > 0);

-- Avisos do certificado: somem com o lote.
ALTER TABLE avisos ADD COLUMN IF NOT EXISTS lote_codigo uuid REFERENCES lotes_certificado(codigo) ON DELETE CASCADE;
ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check;
ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN (
    'tarefa_recebida', 'capacitacao_nova', 'tarefa_para_aprovar', 'tarefa_aprovada', 'tarefa_devolvida',
    'periodo_para_aprovar', 'periodo_aprovado', 'periodo_recusado',
    'certificados_para_assinar', 'certificado_disponivel'));
