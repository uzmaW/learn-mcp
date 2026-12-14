# Step 19 - Generative UI dashboard

## What this step adds

- **A dashboard tool.** `get_dashboard` returns the sales summary, the recent
  orders, the recent events and the plan usage in one call.
- **A dashboard endpoint.** `GET /dashboard` serves the same payload for the
  hosted page.
- **A dashboard widget.** The `ui://stockroom/dashboard.html` widget renders
  the payload.

## Key implementation notes

- The dashboard is assembled on the server so the client needs one call
  instead of four.
- The payload is the same for the tool, the endpoint and the widget, which
  keeps the three surfaces consistent.
- The company target is added to the summary, so the model can tell whether
  the target was hit without a second call.

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
  |-- /ui/*              -> hosted widgets and dashboard
  |-- /metrics           -> tool call counters
  |-- /dashboard         -> dashboard payload
  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd step-19-generative-ui-dashboard
npm install
npm run dev        # http://127.0.0.1:8719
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

- For a large company the summary should be cached per month in KV; the
  shape of the payload stays the same.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
