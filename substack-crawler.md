# Substack Crawler — Project Brief

> Documento de arranque para o Claude Code. Cole na raiz do projeto (ex.: `CLAUDE.md` ou `README.md`) e use como contexto inicial.

## Objetivo

Crawler diário de publicações do Substack via **RSS**, rodando em **container Docker** numa VPS, persistindo o conteúdo em **PostgreSQL (Neon)**. Stack em **Node.js (ESM)**. Container efêmero acionado pelo cron do host (`docker run --rm`), sem processo ocioso 24h.

## Decisões já tomadas

- **Ingestão via RSS** (`https://<pub>.substack.com/feed`), não scraping de HTML — mais robusto e educado.
- **Node.js** (não Python). Performance equivalente: o gargalo é I/O de rede, não CPU.
- **Container efêmero + cron do host** (não cron interno nem processo persistente). Um processo por execução, logs por run, sem memória parada.
- **Deduplicação** por `(publication, guid)` com índice único + `ON CONFLICT DO NOTHING` (idempotente).
- **Concorrência limitada** (`p-limit`, máx. 5 feeds simultâneos) para não tomar rate-limit do Substack.
- **Banco compartilhado Neon** — usar connection string com pooler.

## Stack

- Node.js 22, ESM (`"type": "module"`)
- `rss-parser` — parsing dos feeds
- `pg` — cliente PostgreSQL
- `cheerio` — extração de texto limpo do HTML
- `p-limit` — controle de concorrência
- `yaml` — config de feeds

## Estrutura alvo

```
substack-crawler/
├── src/
│   ├── main.js          # entrypoint: carrega feeds, orquestra, fecha pool
│   ├── parser.js        # parseFeed(url) → rows normalizadas
│   ├── db.js            # pool pg + upsertPosts
│   └── feeds.js         # carregar/descobrir feeds (resolver dominio → /feed)
├── migrations/
│   └── 001_init.sql     # schema posts
├── feeds.yaml           # lista de publicações (montado como volume)
├── package.json
├── Dockerfile
├── .env.example
└── CLAUDE.md            # este documento
```

## Schema (migrations/001_init.sql)

```sql
CREATE TABLE IF NOT EXISTS posts (
  id           BIGSERIAL PRIMARY KEY,
  publication  TEXT NOT NULL,
  guid         TEXT NOT NULL,
  url          TEXT NOT NULL,
  title        TEXT,
  author       TEXT,
  published_at TIMESTAMPTZ,
  content_html TEXT,
  content_text TEXT,
  fetched_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (publication, guid)
);

CREATE INDEX IF NOT EXISTS idx_posts_published_at ON posts (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_publication ON posts (publication);
```

## Contrato dos módulos

**`src/parser.js`** exporta `parseFeed(url)` → `Promise<Row[]>`. Cada `Row`:
`{ publication, guid, url, title, author, publishedAt, contentHtml, contentText }`.
Usa `User-Agent: "HeffenCrawler/1.0 (+contato)"`. Deriva `contentText` do HTML via cheerio. Fallback de conteúdo: `content:encoded` → `content` → `summary`.

**`src/db.js`** exporta `upsertPosts(rows)` → `Promise<number>` (nº inseridos) e `closePool()`. Pool único do `pg`. Upsert com `ON CONFLICT (publication, guid) DO NOTHING`, somando `rowCount`.

**`src/feeds.js`** exporta `loadFeeds(path)` → lê `feeds.yaml` (chave `feeds:` com lista de URLs). **Stretch:** `resolveFeed(input)` que aceita `pub.substack.com`, `https://pub.substack.com`, ou URL completa e normaliza para `.../feed`.

**`src/main.js`** orquestra: carrega feeds → `p-limit(5)` → para cada feed `parseFeed` + `upsertPosts`, **um feed que falha não derruba os outros** (try/catch por feed, log e continua) → `closePool()` no fim → `process.exit(1)` em erro fatal.

## feeds.yaml

```yaml
feeds:
  - https://example.substack.com/feed
  - https://outra.substack.com/feed
```

## Dockerfile

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src/ ./src/
COPY feeds.yaml .
ENTRYPOINT ["node", "src/main.js"]
```

## Agendamento (crontab do host)

```bash
0 6 * * * docker run --rm --env-file /opt/substack-crawler/.env \
  -v /opt/substack-crawler/feeds.yaml:/app/feeds.yaml:ro \
  substack-crawler:latest >> /var/log/substack-crawler.log 2>&1
```

`--rm` evita acúmulo de containers. `feeds.yaml` como volume permite editar a lista sem rebuild.

## .env.example

```
DATABASE_URL=postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/db?sslmode=require
```

## Tarefas para o Claude Code (ordem sugerida)

1. Scaffold do projeto: `package.json` (ESM, script `start`), instalar deps.
2. `migrations/001_init.sql` + um pequeno runner (`npm run migrate`) ou aplicar manual.
3. Implementar `db.js`, `parser.js`, `feeds.js`, `main.js` conforme os contratos acima.
4. `Dockerfile` + build local (`docker build -t substack-crawler .`).
5. Teste de fumaça com 1–2 feeds reais e um Postgres local (ou Neon de dev).
6. **Stretch:** `resolveFeed()` para descoberta automática a partir de domínios.
7. **Stretch:** backfill histórico único via `/sitemap.xml` (RSS só traz os recentes).

## Pontos de atenção

- **RSS só traz os posts recentes** (~últimos 20). Para arquivo completo, passada única pelo sitemap; depois o cron mantém atualizado.
- **Conteúdo pago/paywall** não vem completo no RSS — não contornar (viola os termos).
- **Etiqueta de rede:** User-Agent próprio, concorrência limitada; idealmente `If-Modified-Since`/`ETag` no futuro.
- **Idempotência:** reexecuções não duplicam graças ao `ON CONFLICT`.
- **Neon:** usar host com `-pooler` na connection string para não esgotar conexões.
