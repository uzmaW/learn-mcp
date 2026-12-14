# Step 12 - Queues

## What this step adds

- **A background import queue.** `import_orders` parses a CSV and hands the
  rows to the `IMPORTS` queue; the Worker consumes the queue and creates the
  orders off the request path.
- **Import status.** `get_import_status` reports the progress of an import.

## Key implementation notes

- The CSV contract is explicit: `customer`, `total_cents`, `currency`,
  `note` and `created_at`. Rows that fail validation are recorded with their
  error instead of stopping the import.
- The request only enqueues; the queue consumer does the writes, so a large
  import never blocks an MCP call.
- Imports are chunked, so one message stays well below the queue message
  size limit.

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
cd step-12-queues
npm install
npm run dev        # http://127.0.0.1:8712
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

- Use a dead letter queue for the failed messages (already configured in
  `wrangler.jsonc`) and alert on its depth.
- For very large imports, write the rows to R2 and let the consumer stream
  them instead of carrying them in the message.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
