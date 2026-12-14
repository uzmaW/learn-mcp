#!/usr/bin/env python3
"""Write NOTES.md for every generated step folder."""

from pathlib import Path

STEPS = Path("/tmp/mcp-learn-done-build/steps")

TEMPLATE = """# {title}

## What this step adds

{adds}

## Key implementation notes

{notes}

## Architecture in this step

```
Worker (Cloudflare)
  |
  |-- POST /mcp            -> createMcpHandler -> createStockroomServer()
  |-- POST /api/auth/*     -> sign-up / sign-in / sign-out / me
{extra_routes}  |
  |-- D1 (DB)              -> identity, sales and event rows
  |-- KV (CACHE)           -> account notes
  |-- Durable Objects      -> per-user drafts and rate limits
  |-- Queues               -> CSV imports and event delivery
  |-- Workflows            -> durable sales reports
```

## Run locally

```bash
cd {directory}
npm install
npm run dev        # http://127.0.0.1:{port}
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

{production}

## Files

- `src/index.ts` - Worker entry: HTTP routes, auth, MCP handler
- `src/mcp.ts` - Tool composition for this step
- `src/features/*` - One module per feature area
- `src/db/*` - D1 queries
- `migrations/*` - D1 schema
- `test/*.test.ts` - Unit tests
- `e2e/` - End-to-end suite and harness
- `wrangler.jsonc` - Bindings for this step
"""

DATA = {
    "04": {
        "adds": """- **Session auth in D1.** `POST /api/auth/sign-up`, `POST /api/auth/sign-in`,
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
  requirements.""",
        "notes": """- The Worker is stateless: the identity comes from the bearer token on every
  request, never from module scope.
- `authenticatePrincipal` resolves the token to a session, then re-reads the
  membership row so a revoked role takes effect on the next call.
- `guardedTool` wraps every tool call with the rate limit, the usage meter and
  the audit write, and turns errors into `isError` results instead of
  exceptions.""",
        "production": """- Password hashing is deliberately simple so the step stays readable. A
  production deployment should use a managed identity provider (the Worker
  already speaks to one through `AUTH_IDENTITY_URL`) and keep the D1 session
  table only as a fallback.
- The `DEV_TOKEN` bypass only works when `DEV_TOKEN` is set; never set it in
  production.""",
    },
    "05": {
        "adds": """- **A sales schema in third normal form.** `companies`, `customers`,
  `products`, `orders`, `order_items` and `company_settings` live in D1.
- **Read tools.** `get_sales_summary` (monthly and per-customer totals),
  `list_orders`, `list_customers` and `list_products`.""",
        "notes": """- Every query filters on `company_id`; the tenant is part of the key, not a
  filter applied in application code.
- `get_sales_summary` aggregates in SQL and only returns the rows the company
  owns, so the model never sees another tenant's numbers.
- The migration `0002_sales.sql` is additive, so this step still deploys on
  top of the identity schema from step 04.""",
        "production": """- The step runs against D1. The production profile uses Postgres through
  Hyperdrive; the queries are written to be portable (`?` placeholders and no
  D1-specific functions in the aggregate path).""",
    },
    "06": {
        "adds": """- **Transactional writes.** `create_order` writes the order and its lines in a
  single `DB.batch`, so a half-written order cannot survive.
- **Reads by id.** `get_order` fetches one order with its lines.
- **Pagination.** `list_orders` returns a `nextCursor` built from the creation
  timestamp, so a client can walk the order list without duplicates.""",
        "notes": """- `create_order` resolves the customer by name first and only creates a
  customer row when the name is new.
- The order emits an `order.created` event after the write, which is the
  hook the events and webhooks steps build on.
- `get_order` refuses to read an order from another company: the company id is
  part of the `WHERE` clause.""",
        "production": """- The Hyperdrive binding is configured in `wrangler.jsonc` but is only used
  when the Postgres path is enabled; locally everything runs on D1.
- For production, run the write path inside a Postgres transaction so the
  order and its event row land together.""",
    },
    "07": {
        "adds": """- **Tenant context on every call.** The tenant is derived from the signed-in
  membership, never from the tool arguments.
- **Role enforcement.** Members cannot list or change company members; only
  owners and admins can.
- **Isolation tests.** The unit and e2e suites create a second company and
  prove that it sees none of the first company's orders or notes.""",
        "notes": """- Tool arguments never carry a company id. If a caller asks for another
  company's data, the query still scopes to the caller's company, so the
  answer is simply empty.
- `ensureCompanyMembership` runs on every request, so changing a role takes
  effect immediately.""",
        "production": """- Row level security in Postgres is the stronger version of this pattern.
  The D1 implementation keeps the same shape: every query is written with the
  tenant in the `WHERE` clause.""",
    },
    "08": {
        "adds": """- **A knowledge base.** `ingest_documents` stores a document and splits it into
  chunks; `list_knowledge_documents` lists what was stored.
- **Semantic search.** `semantic_search` scores the chunks against the query
  and answers with citations (`path`, `title`, `score`).
- **Abstention.** When nothing scores above `minScore` the tool says so
  instead of inventing an answer.""",
        "notes": """- The local build uses deterministic hashed embeddings (256 dimensions) and
  token coverage scoring. That keeps the step self-contained and makes the
  scores explainable.
- Every answer carries the source path, so a client can show where a claim
  came from.
- Documents are tenant scoped: a search never returns another company's
  passages.""",
        "production": """- The production profile uses pgvector through Hyperdrive with the same
  interface. Swap `lib/knowledge.ts` for the pgvector implementation and the
  tool contract does not change.
- Scores are comparable within one corpus only; the production version keeps
  the embedding model version next to the vectors so old documents can be
  re-embedded.""",
    },
    "09": {
        "adds": """- **MCP Apps widgets.** The server publishes `ui://stockroom/*.html`
  resources and attaches `_meta.ui.resourceUri` to the tool results that
  should render as a widget.
- **Hosted pages.** `/ui/dashboard` serves the full dashboard and
  `/ui/widget/{name}` serves a single widget, both with a strict
  `Content-Security-Policy`.
- **Widget set.** KPI, table, chart, form, report, plan and dashboard.""" ,
        "notes": """- The widgets are plain HTML documents: no build step, no framework and no
  external scripts, so they also work inside a sandboxed client.
- `text(value, structured, widget)` attaches the widget metadata in one
  place, which keeps every tool call site consistent.
- The widget pages never fetch data themselves; the tool result carries the
  data they render.""",
        "production": """- A production deployment can serve the same widgets from Cloudflare Pages
  or an assets bucket and keep the `ui://` URIs stable.""",
    },
    "10": {
        "adds": """- **A shared skill.** `monthly-sales-review` is served as a skill with a
  `SKILL.md` and a reference checklist.
- **A company skill.** The company's target, product terms and sign-off steps
  are turned into a second skill for the tenant.
- **Skill tools.** `list_skills` lists the skills with their `skill://` URIs
  and `update_company_playbook` (owner/admin) updates the company skill.""",
        "notes": """- The skills extension is attached to the server before the first request is
  handled, so clients discover the skills through the standard protocol
  methods.
- The company skill is rebuilt from the settings on every request, which keeps
  the model and the database in sync without a separate publish step.
- Members cannot change the playbook.""",
        "production": """- The production profile keeps the shared skills in the repository and the
  company skills in Postgres, with the same `SkillSource` adapter in front of
  both.""",
    },
    "11": {
        "adds": """- **A per-user Durable Object.** `UserState` holds the draft order, the rate
  limit counters and the event subscriptions for one user of one company.
- **Draft tools.** `create_draft_order`, `get_draft_order`,
  `clear_draft_order` and `finalize_draft_order`.""",
        "notes": """- The object is addressed by `${companyId}:${userId}`, so two users in the
  same company never see each other's drafts.
- The rate limit lives in the same object, which makes it exact instead of
  eventually consistent.
- `guardedTool` checks the rate limit before the tool body runs.""",
        "production": """- Durable Objects are strongly consistent and single threaded, which is why
  the draft and the counter share one object.
- The migrations in `wrangler.jsonc` tag the SQLite classes; run
  `wrangler deploy` once to create them.""",
    },
    "12": {
        "adds": """- **A background import queue.** `import_orders` parses a CSV and hands the
  rows to the `IMPORTS` queue; the Worker consumes the queue and creates the
  orders off the request path.
- **Import status.** `get_import_status` reports the progress of an import.""",
        "notes": """- The CSV contract is explicit: `customer`, `total_cents`, `currency`,
  `note` and `created_at`. Rows that fail validation are recorded with their
  error instead of stopping the import.
- The request only enqueues; the queue consumer does the writes, so a large
  import never blocks an MCP call.
- Imports are chunked, so one message stays well below the queue message
  size limit.""",
        "production": """- Use a dead letter queue for the failed messages (already configured in
  `wrangler.jsonc`) and alert on its depth.
- For very large imports, write the rows to R2 and let the consumer stream
  them instead of carrying them in the message.""",
    },
    "13": {
        "adds": """- **A sales report workflow.** `SalesReportWorkflow` loads the summary, waits
  for a manager approval and writes the finished report.
- **Report tools.** `start_sales_report`, `get_report_status`,
  `approve_sales_report` and `list_reports`.
- **A synchronous fallback.** When the `REPORTS` binding is missing the tool
  completes the report inline instead of failing.""",
        "notes": """- `step.waitForEvent` needs the event type and a timeout:
  `waitForEvent("manager-approval", { type: "manager-approval", timeout: "24 hours" })`.
  Without the options object the runtime throws.
- The workflow only waits for approval for owners and admins; members get the
  finished summary straight away.
- Every transition is written to the `reports` table, so the client can poll
  the status even when the workflow is asleep.""",
        "production": """- Workflows are billed by run time and survive deploys. The report id is the
  workflow instance id, so `get_report_status` can look at both the database
  row and the instance.""",
    },
    "14": {
        "adds": """- **Task handlers.** The server answers `tasks/get` and `tasks/update`, so a
  client with Tasks support receives a real task handle instead of a plain
  run id.
- **Task payloads.** `generate_sales_report` returns a task payload when the
  client advertises the tasks capability, and the polling tools when it does
  not.""",
        "notes": """- The capability is declared in the server capabilities
  (`io.modelcontextprotocol/tasks`), and the client capability decides which
  shape the tool returns.
- `tasks/update` carries the manager approval, so the approval can arrive
  through the task channel or through `approve_sales_report`.
- Both paths end in the same `reports` row.""",
        "production": """- Task state is kept in the Durable Object of the reporting company, so a
  client can reconnect and still poll the task.""",
    },
    "15": {
        "adds": """- **Event tools.** `list_recent_events`, `subscribe_events`,
  `unsubscribe_events` and `list_subscriptions`.
- **Subscriptions in the Durable Object.** A subscription is a webhook URL or
  a poll cursor, stored per user.
- **Signed webhooks.** Outbound deliveries are signed with HMAC-SHA256 and
  carry the `x-stockroom-signature` header.""",
        "notes": """- Events are written to the `events` table with a dedupe key, so a retried
  write does not create a second event.
- The event queue is optional: without the `EVENTS` binding the event is
  still stored and can be polled.
- The subscription secret never leaves the Durable Object.""",
        "production": """- Webhook delivery is retried by the queue consumer and dead-lettered after
  the configured number of attempts.
- Signatures follow the `v1,<base64>` convention so several secret formats
  can be rotated without breaking the receivers.""",
    },
    "16": {
        "adds": """- **An audit log.** Every tool call is written to `audit_log` with the tool
  name, the outcome and the duration.
- **An audit tool.** `list_audit_log` is restricted to owners and admins.
- **Security headers.** Every response carries a strict
  `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy` and
  `X-Frame-Options`.""",
        "notes": """- The audit write happens inside `guardedTool`, so it also records the calls
  that failed.
- `features/security.ts` also contains `looksLikeInjection`, the helper that
  marks text coming from user data so it is never treated as an instruction.
- The security headers are applied by the Worker entry, which means a new
  route cannot forget them.""",
        "production": """- Keep the audit table append-only in production and export it to a log
  pipeline; it is the evidence for the threat model in the step notes.
- Rotate secrets and check `list_audit_log` for unexpected role changes.""",
    },
    "17": {
        "adds": """- **A metrics endpoint.** `GET /metrics` returns the tool call counters, the
  failure count and the average duration.
- **A metrics tool.** `server_metrics` gives the model the same counters.
- **An eval suite.** The unit tests cover the tool contracts, the tenant
  boundaries and the error paths, and the e2e suite covers the HTTP
  behaviour of the deployed worker.""",
        "notes": """- The counters come from the audit log, so they need no extra bookkeeping.
- `wrangler.jsonc` enables the Workers observability, which adds the request
  traces next to the application counters.
- The eval suite is the regression net for the later steps: every new step
  keeps the earlier tests green.""",
        "production": """- Ship the counters to a metrics backend and alert on the failure rate.
- The knowledge search has its own eval set (query, expected document,
  expected abstention) so a change in the scorer cannot silently break the
  answers.""",
    },
    "18": {
        "adds": """- **A deployable worker configuration.** `wrangler.jsonc` names the worker,
  points at `src/index.ts`, binds D1, KV, the Durable Objects, the queues and
  the workflow, and enables observability.
- **Migration scripts.** `npm run db:migrate:local` and
  `npm run db:migrate:remote` apply the D1 migrations.
- **A configuration test.** The deploy test reads the shipped configuration
  and checks the bindings and the scripts.""",
        "notes": """- The worker name is `learn-mcp-step-18`; change it before deploying so
  the URL is yours.
- The D1 database id in `wrangler.jsonc` is a placeholder. Create a database
  with `wrangler d1 create learn-mcp` and paste the id.
- The queues and the workflow are created by the first deploy.""",
        "production": """- Set the secrets with `wrangler secret put` rather than in the config:
  `DEV_TOKEN`, `INTERNAL_TOKEN`, `STRIPE_SECRET_KEY` and the Stripe price ids.
- Deploy with `npm run deploy` and apply the migrations against the remote
  database before the first request.""",
    },
    "19": {
        "adds": """- **A dashboard tool.** `get_dashboard` returns the sales summary, the recent
  orders, the recent events and the plan usage in one call.
- **A dashboard endpoint.** `GET /dashboard` serves the same payload for the
  hosted page.
- **A dashboard widget.** The `ui://stockroom/dashboard.html` widget renders
  the payload.""",
        "notes": """- The dashboard is assembled on the server so the client needs one call
  instead of four.
- The payload is the same for the tool, the endpoint and the widget, which
  keeps the three surfaces consistent.
- The company target is added to the summary, so the model can tell whether
  the target was hit without a second call.""",
        "production": """- For a large company the summary should be cached per month in KV; the
  shape of the payload stays the same.""",
    },
    "20": {
        "adds": """- **Plans and usage.** `get_plan_usage` reports the plan, the units used this
  month and the remaining units.
- **An upgrade path.** `upgrade_plan` starts a Stripe checkout, or applies the
  upgrade locally when no billing provider is configured.
- **A meter.** The `CompanyMeter` Durable Object counts the units per company
  and per month, and blocks the calls that exceed the plan.""",
        "notes": """- The meter is checked before the tool body runs, so an over-quota company
  gets a clear `402` instead of a half-finished action.
- The billing tables live in their own migration, so an existing deployment
  can add billing without touching the data.
- `checkoutCompany` and `markCheckoutPaid` implement the webhook side of the
  checkout.""",
        "production": """- Set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM` as
  secrets. `CHECKOUT_BASE_URL` must use HTTPS.
- The Stripe webhook endpoint should call `markCheckoutPaid`; the local
  upgrade path only exists for development.""",
    },
    "21": {
        "adds": """- **A REST surface.** `GET /api/orders`, `POST /api/orders` and
  `GET /api/summary` serve first-party clients that cannot speak MCP.
- **An internal token.** The REST surface is guarded by
  `INTERNAL_TOKEN`, never by a user session.
- **Everything from the earlier steps.** Auth, sales, search, widgets,
  skills, drafts, imports, reports, tasks, events, the audit log, the
  metrics and the dashboard all ship together.""",
        "notes": """- The REST handlers reuse the same `db/` modules as the tools, so both
  surfaces return the same data with the same tenant rules.
- The internal token is compared in constant time.
- `src/rest.ts` is the only place that knows about the REST shape; the MCP
  server does not change when the REST API grows.""",
        "production": """- Rotate `INTERNAL_TOKEN` regularly and give each first-party client its own
  token instead of sharing one.
- The REST surface is rate limited per company before it goes public.
- This is the build to publish: add the secrets, apply the migrations, deploy
  and register the MCP server with the clients.""",
    },
}


TITLES = {
    "04": "Step 04 - Authorization with D1",
    "05": "Step 05 - Relational databases",
    "06": "Step 06 - Production data tools",
    "07": "Step 07 - Multi-tenancy",
    "08": "Step 08 - Semantic search",
    "09": "Step 09 - Generative UI with MCP Apps",
    "10": "Step 10 - Skills over MCP",
    "11": "Step 11 - Durable Objects",
    "12": "Step 12 - Queues",
    "13": "Step 13 - Cloudflare Workflows",
    "14": "Step 14 - Tasks",
    "15": "Step 15 - Events",
    "16": "Step 16 - Security hardening",
    "17": "Step 17 - Testing and observability",
    "18": "Step 18 - Deploy and test",
    "19": "Step 19 - Generative UI dashboard",
    "20": "Step 20 - Billing and distribution",
    "21": "Step 21 - Capstone MCP app",
}

def main():
    for folder in sorted(STEPS.iterdir()):
        step = folder.name.split("-")[1]
        info = DATA[step]
        directory = folder.name
        port = 8700 + int(step)
        extra_routes = ""
        if int(step) >= 9:
            extra_routes += "  |-- /ui/*              -> hosted widgets and dashboard\n"
        if int(step) >= 17:
            extra_routes += "  |-- /metrics           -> tool call counters\n"
        if int(step) >= 19:
            extra_routes += "  |-- /dashboard         -> dashboard payload\n"
        if int(step) >= 21:
            extra_routes += "  |-- /api/*             -> REST surface (internal token)\n"
        body = TEMPLATE.format(
            title=TITLES[step],
            adds=info["adds"],
            notes=info["notes"],
            production=info["production"],
            directory=directory,
            port=port,
            extra_routes=extra_routes,
        )
        (folder / "NOTES.md").write_text(body)
        print(f"wrote NOTES.md for {folder.name}")


if __name__ == "__main__":
    main()
