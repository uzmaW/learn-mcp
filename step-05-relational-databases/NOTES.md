# Step 05 - Relational databases

## What this step adds

- **A sales schema in third normal form.** `companies`, `customers`,
  `products`, `orders`, `order_items` and `company_settings` live in D1.
- **Read tools.** `get_sales_summary` (monthly and per-customer totals),
  `list_orders`, `list_customers` and `list_products`.

## Key implementation notes

- Every query filters on `company_id`; the tenant is part of the key, not a
  filter applied in application code.
- `get_sales_summary` aggregates in SQL and only returns the rows the company
  owns, so the model never sees another tenant's numbers.
- The migration `0002_sales.sql` is additive, so this step still deploys on
  top of the identity schema from step 04.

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
cd step-05-relational-databases
npm install
npm run dev        # http://127.0.0.1:8705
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

- The step runs against D1. The production profile uses Postgres through
  Hyperdrive; the queries are written to be portable (`?` placeholders and no
  D1-specific functions in the aggregate path).

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
