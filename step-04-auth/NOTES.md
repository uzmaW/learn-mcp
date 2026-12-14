# Step 04 - Authorization with D1

## What this step adds

- **Session auth in D1.** `POST /api/auth/sign-up`, `POST /api/auth/sign-in`,
  `POST /api/auth/sign-out` and `GET /api/auth/me`. Passwords are hashed with
  PBKDF2 (100k iterations, SHA-256) and a per-user salt; the session token is
  random and only its SHA-256 hash is stored.
- **Companies and roles.** Every sign-up creates a company and an `owner`
  membership. The identity carries `owner`, `admin` or `member`, and role
  checks happen inside every tool.
- **Account notes in KV.** `create_note`, `list_notes`, `get_note` and
  `delete_note` store notes per company and user in the `CACHE` namespace.
- **Protected resource metadata.** `/.well-known/oauth-protected-resource`
  advertises the `mcp:tools` scope so MCP clients can discover the auth
  requirements.

## Key implementation notes

- The Worker is stateless: the identity comes from the bearer token on every
  request, never from module scope.
- `authenticatePrincipal` resolves the token to a session, then re-reads the
  membership row so a revoked role takes effect on the next call.
- `guardedTool` wraps every tool call with the rate limit, the usage meter and
  the audit write, and turns errors into `isError` results instead of
  exceptions.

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
cd step-04-auth
npm install
npm run dev        # http://127.0.0.1:8704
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

- Password hashing is deliberately simple so the step stays readable. A
  production deployment should use a managed identity provider (the Worker
  already speaks to one through `AUTH_IDENTITY_URL`) and keep the D1 session
  table only as a fallback.
- The `DEV_TOKEN` bypass only works when `DEV_TOKEN` is set; never set it in
  production.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
