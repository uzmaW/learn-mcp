# Step 10 - Skills over MCP

## What this step adds

- **A shared skill.** `monthly-sales-review` is served as a skill with a
  `SKILL.md` and a reference checklist.
- **A company skill.** The company's target, product terms and sign-off steps
  are turned into a second skill for the tenant.
- **Skill tools.** `list_skills` lists the skills with their `skill://` URIs
  and `update_company_playbook` (owner/admin) updates the company skill.

## Key implementation notes

- The skills extension is attached to the server before the first request is
  handled, so clients discover the skills through the standard protocol
  methods.
- The company skill is rebuilt from the settings on every request, which keeps
  the model and the database in sync without a separate publish step.
- Members cannot change the playbook.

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
cd step-10-skills-over-mcp
npm install
npm run dev        # http://127.0.0.1:8710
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

- The production profile keeps the shared skills in the repository and the
  company skills in Postgres, with the same `SkillSource` adapter in front of
  both.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
