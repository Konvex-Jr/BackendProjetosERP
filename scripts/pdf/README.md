# Gerador de PDF

Transforma um Markdown da documentação em PDF com o visual da Konvex: capa, sumário com páginas, figuras numeradas e rodapé.

```bash
cd scripts/pdf && npm install && npx playwright install chromium     # só na primeira vez
node scripts/pdf/gerar.mjs docs/uso/manual.md saida/manual.pdf       # na raiz do repositório
```

`npm run documentos` gera de uma vez os arquivos que o `documentacao:erp` anexa no sistema. Ele precisa do material interno em `.konvex/interno/`, que fica fora do git.

A fonte começa com `titulo`, `subtitulo`, `autor` e `data` entre duas linhas `---`. Com `capitulos: corridos`, os capítulos não começam em página nova.

- O primeiro título (`#`) vira a capa, os de nível 2 abrem capítulo e os de nível 3 entram no sumário.
- Uma imagem sozinha no parágrafo vira figura, com o texto alternativo como legenda.
- `<!-- incluir: outro.md -->` traz outro documento como capítulo.
- Blocos `mermaid` viram diagrama.

Os PDFs prontos não entram no repositório: vão para a Biblioteca do projeto "ERP Konvex", no próprio sistema.
