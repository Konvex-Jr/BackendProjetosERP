#!/usr/bin/env bash
# Gera os documentos que o `documentacao:erp` anexa na Biblioteca do projeto ERP Konvex.
# A Apresentação e o material interno ficam fora do git, em .konvex/interno/.
set -euo pipefail
cd "$(dirname "$0")/../.."

INTERNO=.konvex/interno
SAIDA=$PWD/.konvex/saida
for arquivo in apresentacao.md publicacao.md; do
    [ -f "$INTERNO/$arquivo" ] || { echo "Falta $INTERNO/$arquivo (material interno, fora do git)." >&2; exit 1; }
done
mkdir -p "$SAIDA"

gerar() { node scripts/pdf/gerar.mjs "$1" "$SAIDA/$2.pdf"; }
gerar docs/uso/manual.md manual-de-uso
gerar docs/arquitetura/documento-tecnico.md documento-tecnico
gerar "$INTERNO/apresentacao.md" apresentacao-e-plano-2027
gerar "$INTERNO/publicacao.md" publicacao

# Sem CLAUDE.md nem acompanhamento: só roteiro, desenhos e planos.
rm -f "$SAIDA/material-interno.zip"
(cd "$INTERNO" && zip -qrX "$SAIDA/material-interno.zip" publicacao.md desenhos planos)
ls -lh "$SAIDA"
