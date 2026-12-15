# Projeto "ERP Konvex" dentro do ERP

Conteúdo carregado no próprio sistema pelo script `source/scripts/documentacaoErp.ts`
(desenho em `docs/superpowers/specs/2026-12-15-documentacao-erp-design.md`).

- `projeto.json`: dados do projeto (área e classe pelo nome, já cadastradas no sistema).
- `fases.json`: fases do cronograma, na ordem.
- `tarefas.json`: uma tarefa por entrega; `conclusao` nula = tarefa aberta.
- `requisitos.json`: tipo (`RF`, `RNF`, `RN`, `AC`) e texto, começando pelo módulo.
- `requisitos-antigos.json`: ao tirar ou reescrever um requisito de `requisitos.json`, mova o antigo (tipo e texto) para cá, para o script excluí-lo do sistema.
- `biblioteca.json`: documentos do repositório que viram itens da Biblioteca ligados ao projeto.

O script reconhece o que é dele pelo nome ou título: um projeto, fase, tarefa ou item da Biblioteca criado à mão com o mesmo nome é assumido e atualizado. Tarefa excluída (na lixeira) é criada de novo na rodada seguinte. Documento tirado de `biblioteca.json` continua no sistema: exclua o item pela tela.

Nada de servidor, senhas ou comandos de publicação aqui: o conteúdo fica visível no sistema.

## Rodar

```bash
npm run build
API_URL=http://localhost:5002 ERP_EMAIL=... ERP_SENHA=... npm run documentacao:erp            # só lista
API_URL=http://localhost:5002 ERP_EMAIL=... ERP_SENHA=... npm run documentacao:erp -- --gravar
```

Em produção: primeiro sem `--gravar`, depois `-- --gravar --confirmar`.
