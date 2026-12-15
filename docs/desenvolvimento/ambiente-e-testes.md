# Ambiente e testes

## Subir com Docker

```bash
npm ci
npm run dev:docker
npm run dados:ficticios
```

- **Logs da API:** `docker compose -f docker-compose.dev.yml logs -f api`.
- **Mudou o código:** a API não se reconstrói sozinha. Rode `docker compose -f docker-compose.dev.yml up -d --build --force-recreate api`.
- **Recomeçar do zero** (apaga o banco de desenvolvimento): `docker compose -f docker-compose.dev.yml down -v`.
- **E-mails:** não saem de verdade. Cada um vira uma linha em `.emails-dev/emails.jsonl`, com os links de convite e de senha.
- **Google Agenda:** em desenvolvimento é simulado (`GOOGLE_SIMULADO=1`).

### Portas ocupadas

Se a 5432 ou a 5001 já estiver em uso, escolha outras:

```bash
KONVEX_DB_PORTA=5434 KONVEX_API_PORTA=5002 npm run dev:docker
API_URL=http://localhost:5002 npm run dados:ficticios
VITE_API_URL=http://localhost:5002 npx vite        # no frontend
```

Para não repetir, ponha `KONVEX_DB_PORTA` e `KONVEX_API_PORTA` no `.env`: o Compose lê esse arquivo.

A API de desenvolvimento só aceita a interface em `localhost:5173` ou `localhost:4173` (CORS).

## Subir sem Docker

Com um PostgreSQL local, copie `.env.example` para `.env`, ajuste `DATABASE_URL`, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`, e rode:

```bash
npm run keys          # chaves que assinam os tokens
npm run migrate       # cria as tabelas
npm run seed:admin    # primeira conta
npm start
```

## Testes

| Tipo | Comando | O que cobre |
| --- | --- | --- |
| Unidade e HTTP | `npm test` | Regras e rotas, com repositórios em memória |
| Integração | `npm run test:integracao` | Repositórios e migrações num PostgreSQL real |
| Navegador | `npm run e2e`, no frontend | Todas as telas, por papel, no computador e no celular |

A integração precisa de `DATABASE_URL_TESTE` e **apaga o esquema** do banco indicado. Use um banco descartável. O ambiente de desenvolvimento já cria um, o `konvex_teste`:

```bash
DATABASE_URL_TESTE=postgresql://postgres:postgres@localhost:5432/konvex_teste npm run test:integracao
```

Para rodar um arquivo só: `npx jest --runInBand --testMatch '**/test/integracao/<arquivo>'`.

O CI roda lint, compilação, testes e integração em todo PR. A integração roda duas vezes, em UTC e no fuso de São Paulo, porque erros de data só aparecem em um dos dois.

## Variáveis de ambiente

O [.env.example](../../.env.example) lista as de desenvolvimento, e o [modelo de produção](../../deploy/.env.prod.example) as de produção, com comentários.
