-- Sessão 30 (teste de invasão): o token de acesso morre na hora em que a pessoa sai ou troca a senha.
-- Cada sessão (login, retomada pelo "Manter conectado" ou link de senha) ganha um código, que segue nas renovações
-- e vai dentro do token de acesso. A API recusa o token de uma sessão que foi encerrada.
-- Sessões abertas antes desta migração ficam sem código e ganham um na primeira renovação.
ALTER TABLE refresh_tokens ADD COLUMN sessao UUID;
CREATE INDEX idx_refresh_tokens_sessao ON refresh_tokens(sessao) WHERE sessao IS NOT NULL;
