# Step 17 - Testing and observability

## What this step adds

- **A metrics endpoint.** `GET /metrics` returns the tool call counters, the
  failure count and the average duration.
- **A metrics tool.** `server_metrics` gives the model the same counters.
- **An eval suite.** The unit tests cover the tool contracts, the tenant
  boundaries and the error paths, and the e2e suite covers the HTTP
  behaviour of the deployed worker.

## Key implementation notes

- The counters come from the audit log, so they need no extra bookkeeping.
- `wrangler.jsonc` enables the Workers observability, which adds the request
  traces next to the application counters.
- The eval suite is the regression net for the later steps: every new step
  keeps the earlier tests green.

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
  |-- /ui/*              -> hosted widgets and dashboard
  |-- /metrics           -> tool call counters
  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd step-17-testing-and-observability
npm install
npm run dev        # http://127.0.0.1:8717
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

- Ship the counters to a metrics backend and alert on the failure rate.
- The knowledge search has its own eval set (query, expected document,
  expected abstention) so a change in the scorer cannot silently break the
  answers.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
