-- Sessão 32c: fila de e-mails de aviso, interruptor do perfil, limite de sobrecarga e rotinas diárias.
-- Pode rodar de novo sem quebrar.

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS avisos_email BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS emails_pendentes (
    codigo UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_codigo UUID NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('tarefa_recebida', 'tarefa_para_aprovar', 'tarefa_aprovada',
        'tarefa_devolvida', 'tarefa_vence_amanha', 'tarefa_atrasou')),
    tarefa_codigo UUID NOT NULL REFERENCES tarefas(codigo) ON DELETE CASCADE,
    autor_codigo UUID NULL REFERENCES usuarios(codigo) ON DELETE SET NULL,
    dia_prazo DATE NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    enviado_em TIMESTAMPTZ NULL,
    descartado_em TIMESTAMPTZ NULL,
    tentativas INT NOT NULL DEFAULT 0,
    ultimo_erro TEXT NULL);
-- E-mail de prazo: uma vez por tarefa, pessoa e dia do prazo (mudar o prazo permite um novo).
CREATE UNIQUE INDEX IF NOT EXISTS emails_pendentes_prazo_unico
    ON emails_pendentes (tipo, tarefa_codigo, usuario_codigo, dia_prazo) WHERE dia_prazo IS NOT NULL;
CREATE INDEX IF NOT EXISTS emails_pendentes_a_enviar
    ON emails_pendentes (criado_em) WHERE enviado_em IS NULL AND descartado_em IS NULL;

CREATE TABLE IF NOT EXISTS config_avisos (
    id INT PRIMARY KEY CHECK (id = 1),
    limite_sobrecarga INT NOT NULL DEFAULT 8 CHECK (limite_sobrecarga BETWEEN 1 AND 99));
INSERT INTO config_avisos (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS rotinas_execucao (
    nome VARCHAR(40) PRIMARY KEY,
    dia DATE NOT NULL);
