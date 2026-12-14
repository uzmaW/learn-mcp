# Step 13 - Cloudflare Workflows

## What this step adds

- **A sales report workflow.** `SalesReportWorkflow` loads the summary, waits
  for a manager approval and writes the finished report.
- **Report tools.** `start_sales_report`, `get_report_status`,
  `approve_sales_report` and `list_reports`.
- **A synchronous fallback.** When the `REPORTS` binding is missing the tool
  completes the report inline instead of failing.

## Key implementation notes

- `step.waitForEvent` needs the event type and a timeout:
  `waitForEvent("manager-approval", { type: "manager-approval", timeout: "24 hours" })`.
  Without the options object the runtime throws.
- The workflow only waits for approval for owners and admins; members get the
  finished summary straight away.
- Every transition is written to the `reports` table, so the client can poll
  the status even when the workflow is asleep.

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
cd step-13-cloudflare-workflows
npm install
npm run dev        # http://127.0.0.1:8713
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

- Workflows are billed by run time and survive deploys. The report id is the
  workflow instance id, so `get_report_status` can look at both the database
  row and the instance.

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
