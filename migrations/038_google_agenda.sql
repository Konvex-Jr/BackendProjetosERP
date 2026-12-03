-- Sessão 34b: Google Agenda integrado (só contas @konvexjr.com.br) e saída do link da agenda do perfil.
-- Spec: docs/superpowers/specs/2026-12-02-google-agenda-34b-design.md
-- Pode rodar de novo sem quebrar.

-- 1. Conta do Google conectada por pessoa. O refresh token fica cifrado (AES-256-GCM) pela aplicação.
CREATE TABLE IF NOT EXISTS google_contas (
    usuario_codigo UUID PRIMARY KEY REFERENCES usuarios(codigo) ON DELETE CASCADE,
    email TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    conectado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    precisa_reconectar BOOLEAN NOT NULL DEFAULT false);

-- 2. Estado do consentimento (uso único, vale 10 minutos; a aplicação confere e apaga).
CREATE TABLE IF NOT EXISTS google_estados (
    estado TEXT PRIMARY KEY,
    usuario_codigo UUID NOT NULL REFERENCES usuarios(codigo) ON DELETE CASCADE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now());

-- 3. Situação da reunião no Google: nunca enviada, em dia ou com alteração pendente de envio.
ALTER TABLE reunioes ADD COLUMN IF NOT EXISTS google_estado VARCHAR(10) NOT NULL DEFAULT 'nunca';
ALTER TABLE reunioes DROP CONSTRAINT IF EXISTS reunioes_google_estado_valido;
ALTER TABLE reunioes ADD CONSTRAINT reunioes_google_estado_valido CHECK (google_estado IN ('nunca', 'em_dia', 'pendente'));

-- 4. O cartão "Google Agenda" substitui o campo "Link da agenda" do perfil (os links gravados se perdem).
ALTER TABLE usuarios DROP COLUMN IF EXISTS calendario_url;
