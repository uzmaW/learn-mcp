# Step 08 - Semantic search

## What this step adds

- **A knowledge base.** `ingest_documents` stores a document and splits it into
  chunks; `list_knowledge_documents` lists what was stored.
- **Semantic search.** `semantic_search` scores the chunks against the query
  and answers with citations (`path`, `title`, `score`).
- **Abstention.** When nothing scores above `minScore` the tool says so
  instead of inventing an answer.

## Key implementation notes

- The local build uses deterministic hashed embeddings (256 dimensions) and
  token coverage scoring. That keeps the step self-contained and makes the
  scores explainable.
- Every answer carries the source path, so a client can show where a claim
  came from.
- Documents are tenant scoped: a search never returns another company's
  passages.

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd step-08-semantic-search-pgvector
npm install
npm run dev        # http://127.0.0.1:8708
```

Apply the D1 migrations before the first request:

```bash
npm run db:migrate:local
```

## Test

```bash
npm test           # Workers runtime unit tests (vitest)
npm run test:e2e   # boots wrangler dev and drives /mcp over Streamable HTTP
npm run test:all   # both
```

The e2e suite runs against a throw-away company id, so it can be re-run
without cleaning the local D1 database.

## Production notes

- The production profile uses pgvector through Hyperdrive with the same
  interface. Swap `lib/knowledge.ts` for the pgvector implementation and the
  tool contract does not change.
- Scores are comparable within one corpus only; the production version keeps
  the embedding model version next to the vectors so old documents can be
  re-embedded.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
