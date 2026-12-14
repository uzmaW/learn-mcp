# Step 18 - Deploy and test

## What this step adds

- **A deployable worker configuration.** `wrangler.jsonc` names the worker,
  points at `src/index.ts`, binds D1, KV, the Durable Objects, the queues and
  the workflow, and enables observability.
- **Migration scripts.** `npm run db:migrate:local` and
  `npm run db:migrate:remote` apply the D1 migrations.
- **A configuration test.** The deploy test reads the shipped configuration
  and checks the bindings and the scripts.

## Key implementation notes

- The worker name is `learn-mcp-step-18`; change it before deploying so
  the URL is yours.
- The D1 database id in `wrangler.jsonc` is a placeholder. Create a database
  with `wrangler d1 create learn-mcp` and paste the id.
- The queues and the workflow are created by the first deploy.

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
cd step-18-deploy-and-test
npm install
npm run dev        # http://127.0.0.1:8718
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

- Set the secrets with `wrangler secret put` rather than in the config:
  `DEV_TOKEN`, `INTERNAL_TOKEN`, `STRIPE_SECRET_KEY` and the Stripe price ids.
- Deploy with `npm run deploy` and apply the migrations against the remote
  database before the first request.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
