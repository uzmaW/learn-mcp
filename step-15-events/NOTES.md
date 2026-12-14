# Step 15 - Events

## What this step adds

- **Event tools.** `list_recent_events`, `subscribe_events`,
  `unsubscribe_events` and `list_subscriptions`.
- **Subscriptions in the Durable Object.** A subscription is a webhook URL or
  a poll cursor, stored per user.
- **Signed webhooks.** Outbound deliveries are signed with HMAC-SHA256 and
  carry the `x-stockroom-signature` header.

## Key implementation notes

- Events are written to the `events` table with a dedupe key, so a retried
  write does not create a second event.
- The event queue is optional: without the `EVENTS` binding the event is
  still stored and can be polled.
- The subscription secret never leaves the Durable Object.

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
cd step-15-events
npm install
npm run dev        # http://127.0.0.1:8715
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

- Webhook delivery is retried by the queue consumer and dead-lettered after
  the configured number of attempts.
- Signatures follow the `v1,<base64>` convention so several secret formats
  can be rotated without breaking the receivers.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
