# Step 07 - Multi-tenancy

## What this step adds

- **Tenant context on every call.** The tenant is derived from the signed-in
  membership, never from the tool arguments.
- **Role enforcement.** Members cannot list or change company members; only
  owners and admins can.
- **Isolation tests.** The unit and e2e suites create a second company and
  prove that it sees none of the first company's orders or notes.

## Key implementation notes

- Tool arguments never carry a company id. If a caller asks for another
  company's data, the query still scopes to the caller's company, so the
  answer is simply empty.
- `ensureCompanyMembership` runs on every request, so changing a role takes
  effect immediately.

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
cd step-07-multi-tenancy
npm install
npm run dev        # http://127.0.0.1:8707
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

- Row level security in Postgres is the stronger version of this pattern.
  The D1 implementation keeps the same shape: every query is written with the
  tenant in the `WHERE` clause.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
