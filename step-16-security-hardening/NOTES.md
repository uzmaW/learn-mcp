# Step 16 - Security hardening

## What this step adds

- **An audit log.** Every tool call is written to `audit_log` with the tool
  name, the outcome and the duration.
- **An audit tool.** `list_audit_log` is restricted to owners and admins.
- **Security headers.** Every response carries a strict
  `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy` and
  `X-Frame-Options`.

## Key implementation notes

- The audit write happens inside `guardedTool`, so it also records the calls
  that failed.
- `features/security.ts` also contains `looksLikeInjection`, the helper that
  marks text coming from user data so it is never treated as an instruction.
- The security headers are applied by the Worker entry, which means a new
  route cannot forget them.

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
cd step-16-security-hardening
npm install
npm run dev        # http://127.0.0.1:8716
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

- Keep the audit table append-only in production and export it to a log
  pipeline; it is the evidence for the threat model in the step notes.
- Rotate secrets and check `list_audit_log` for unexpected role changes.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
