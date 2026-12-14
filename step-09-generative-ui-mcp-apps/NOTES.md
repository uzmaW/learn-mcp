# Step 09 - Generative UI with MCP Apps

## What this step adds

- **MCP Apps widgets.** The server publishes `ui://stockroom/*.html`
  resources and attaches `_meta.ui.resourceUri` to the tool results that
  should render as a widget.
- **Hosted pages.** `/ui/dashboard` serves the full dashboard and
  `/ui/widget/{name}` serves a single widget, both with a strict
  `Content-Security-Policy`.
- **Widget set.** KPI, table, chart, form, report, plan and dashboard.

## Key implementation notes

- The widgets are plain HTML documents: no build step, no framework and no
  external scripts, so they also work inside a sandboxed client.
- `text(value, structured, widget)` attaches the widget metadata in one
  place, which keeps every tool call site consistent.
- The widget pages never fetch data themselves; the tool result carries the
  data they render.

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
cd step-09-generative-ui-mcp-apps
npm install
npm run dev        # http://127.0.0.1:8709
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

- A production deployment can serve the same widgets from Cloudflare Pages
  or an assets bucket and keep the `ui://` URIs stable.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
