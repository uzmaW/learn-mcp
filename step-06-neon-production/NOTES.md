# Step 06 - Production data tools

## What this step adds

- **Transactional writes.** `create_order` writes the order and its lines in a
  single `DB.batch`, so a half-written order cannot survive.
- **Reads by id.** `get_order` fetches one order with its lines.
- **Pagination.** `list_orders` returns a `nextCursor` built from the creation
  timestamp, so a client can walk the order list without duplicates.

## Key implementation notes

- `create_order` resolves the customer by name first and only creates a
  customer row when the name is new.
- The order emits an `order.created` event after the write, which is the
  hook the events and webhooks steps build on.
- `get_order` refuses to read an order from another company: the company id is
  part of the `WHERE` clause.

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
cd step-06-neon-production
npm install
npm run dev        # http://127.0.0.1:8706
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

- The Hyperdrive binding is configured in `wrangler.jsonc` but is only used
  when the Postgres path is enabled; locally everything runs on D1.
- For production, run the write path inside a Postgres transaction so the
  order and its event row land together.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
