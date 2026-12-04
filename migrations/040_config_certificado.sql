-- Sessão 36: certificado por projeto. Nomes que assinam o certificado (linha única, id = 1).
-- A assinatura acontece fora do sistema; aqui ficam só os nomes impressos nas linhas de assinatura.
CREATE TABLE config_certificado (
    id smallint PRIMARY KEY CHECK (id = 1),
    presidente_nome text NOT NULL DEFAULT '',
    orientador_nome text NOT NULL DEFAULT ''
);

INSERT INTO config_certificado (id) VALUES (1);
