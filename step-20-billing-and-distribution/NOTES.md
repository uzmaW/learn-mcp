# Step 20 - Billing and distribution

## What this step adds

- **Plans and usage.** `get_plan_usage` reports the plan, the units used this
  month and the remaining units.
- **An upgrade path.** `upgrade_plan` starts a Stripe checkout, or applies the
  upgrade locally when no billing provider is configured.
- **A meter.** The `CompanyMeter` Durable Object counts the units per company
  and per month, and blocks the calls that exceed the plan.

## Key implementation notes

- The meter is checked before the tool body runs, so an over-quota company
  gets a clear `402` instead of a half-finished action.
- The billing tables live in their own migration, so an existing deployment
  can add billing without touching the data.
- `checkoutCompany` and `markCheckoutPaid` implement the webhook side of the
  checkout.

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
cd step-20-billing-and-distribution
npm install
npm run dev        # http://127.0.0.1:8720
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

- Set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM` as
  secrets. `CHECKOUT_BASE_URL` must use HTTPS.
- The Stripe webhook endpoint should call `markCheckoutPaid`; the local
  upgrade path only exists for development.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
