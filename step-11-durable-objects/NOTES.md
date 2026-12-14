# Step 11 - Durable Objects

## What this step adds

- **A per-user Durable Object.** `UserState` holds the draft order, the rate
  limit counters and the event subscriptions for one user of one company.
- **Draft tools.** `create_draft_order`, `get_draft_order`,
  `clear_draft_order` and `finalize_draft_order`.

## Key implementation notes

- The object is addressed by `${companyId}:${userId}`, so two users in the
  same company never see each other's drafts.
- The rate limit lives in the same object, which makes it exact instead of
  eventually consistent.
- `guardedTool` checks the rate limit before the tool body runs.

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
  |-- /ui/*              -> hosted widgets and dashboard
  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd step-11-durable-objects
npm install
npm run dev        # http://127.0.0.1:8711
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

- Durable Objects are strongly consistent and single threaded, which is why
  the draft and the counter share one object.
- The migrations in `wrangler.jsonc` tag the SQLite classes; run
  `wrangler deploy` once to create them.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
