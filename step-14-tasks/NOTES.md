# Step 14 - Tasks

## What this step adds

- **Task handlers.** The server answers `tasks/get` and `tasks/update`, so a
  client with Tasks support receives a real task handle instead of a plain
  run id.
- **Task payloads.** `generate_sales_report` returns a task payload when the
  client advertises the tasks capability, and the polling tools when it does
  not.

## Key implementation notes

- The capability is declared in the server capabilities
  (`io.modelcontextprotocol/tasks`), and the client capability decides which
  shape the tool returns.
- `tasks/update` carries the manager approval, so the approval can arrive
  through the task channel or through `approve_sales_report`.
- Both paths end in the same `reports` row.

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
cd step-14-tasks
npm install
npm run dev        # http://127.0.0.1:8714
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

- Task state is kept in the Durable Object of the reporting company, so a
  client can reconnect and still poll the task.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
