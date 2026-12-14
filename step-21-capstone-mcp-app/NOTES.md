# Step 21 - Capstone MCP app

## What this step adds

- **A REST surface.** `GET /api/orders`, `POST /api/orders` and
  `GET /api/summary` serve first-party clients that cannot speak MCP.
- **An internal token.** The REST surface is guarded by
  `INTERNAL_TOKEN`, never by a user session.
- **Everything from the earlier steps.** Auth, sales, search, widgets,
  skills, drafts, imports, reports, tasks, events, the audit log, the
  metrics and the dashboard all ship together.

## Key implementation notes

- The REST handlers reuse the same `db/` modules as the tools, so both
  surfaces return the same data with the same tenant rules.
- The internal token is compared in constant time.
- `src/rest.ts` is the only place that knows about the REST shape; the MCP
  server does not change when the REST API grows.

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
  |-- /ui/*              -> hosted widgets and dashboard
  |-- /metrics           -> tool call counters
  |-- /dashboard         -> dashboard payload
  |-- /api/*             -> REST surface (internal token)
  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd step-21-capstone-mcp-app
npm install
npm run dev        # http://127.0.0.1:8721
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

- Rotate `INTERNAL_TOKEN` regularly and give each first-party client its own
  token instead of sharing one.
- The REST surface is rate limited per company before it goes public.
- This is the build to publish: add the secrets, apply the migrations, deploy
  and register the MCP server with the clients.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
