# Deployment runbook

This is the runbook for the live platform. Every unit is deployed on its own,
so one unit can be replaced without touching the others.

## What is live

| Piece | Address | What it does |
| --- | --- | --- |
| Auth server | `https://stockroom-auth-server.meenathemes.workers.dev` | OAuth 2.1: authorize, token, jwks, introspect |
| Stockroom MCP | `https://stockroom-mcp-server.meenathemes.workers.dev/mcp` | The MCP server, with D1, KV, Queues, Durable Objects and a Workflow |
| Edge gateway | `https://stockroom-edge-gateway.meenathemes.workers.dev/mcp` | CORS, token check, rate limit, request id |
| Dashboard API | `https://learn-mcp-ui-dashboard.meenathemes.workers.dev` | The browser client's gateway |
| Dashboard shell | `https://mcp-ui-dashboard.meenathemes.workers.dev` | The static UI, deployed to Cloudflare Pages |

The request path in production:

```
browser (Pages shell)
  -> dashboard API worker        (service binding MCP_GATEWAY)
  -> edge gateway                (service binding STOCKROOM)
  -> stockroom MCP server        (service binding AUTH for the JWKS)
  -> D1, KV, Queues, Durable Objects, Workflow
```

## Why service bindings

A worker cannot fetch a `workers.dev` address from inside a worker: the
request comes back as `404 error code: 1042`. Every worker-to-worker call in
the platform therefore goes through a service binding:

- the gateway calls the Stockroom through `STOCKROOM`,
- the gateway and the Stockroom call the auth server through `AUTH`,
- the dashboard calls the gateway through `MCP_GATEWAY`.

Local development points at `http://127.0.0.1:...`, so the code keeps using
the plain fetch there. The rule lives in one place per unit:
`usesServiceBinding(url)` in `src/oauth.ts` or `src/index.ts`.

## Resources

| Resource | Name | Where it lives |
| --- | --- | --- |
| D1 | `stockroom-mcp` | the Stockroom database |
| D1 | `stockroom-auth-server` | the OAuth clients, codes, refresh tokens and signing key |
| KV | `CACHE` | the Stockroom cache |
| KV | `RATE_LIMIT_KV` | the gateway rate limit counters |
| Queues | `learn-mcp-order-imports`, `learn-mcp-events` | the import and event feeds |
| Durable Objects | `UserState`, `CompanyMeter` | drafts and usage meters |
| Workflow | `learn-mcp-sales-report` | the sales report workflow |

The ids live in each unit's `wrangler.jsonc`.

## Secrets

| Secret | Unit | What it is |
| --- | --- | --- |
| `SERVICE_TOKEN` | gateway, Stockroom | the shared secret for service-to-service calls |
| `MCP_UPSTREAM_TOKEN` | dashboard | the gateway's service token |

Set a secret with `npx wrangler secret put NAME` and the value on stdin. A
secret is never written to a file.

## Deploying

```bash
# 1. the auth server
cd platform/services/auth-server
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy

# 2. the Stockroom MCP server
cd ../stockroom-mcp
npx wrangler d1 migrations apply DB --remote
npx wrangler d1 execute DB --remote --file=./scripts/seed-demo.sql
npx wrangler deploy

# 3. the edge gateway
cd ../edge-gateway
npx wrangler deploy

# 4. the dashboard API worker
cd ../../mcp-ui-dashboard
npx wrangler deploy

# 5. the dashboard shell on Cloudflare Pages
npm run deploy:pages
```

`npm run deploy:pages` writes `public/config.js` with the endpoint the shell
calls, then uploads `public/` to the Pages project. Set
`MCP_DASHBOARD_ENDPOINT` to point the shell at another gateway.

## The demo data

`platform/services/stockroom-mcp/scripts/seed-demo.sql` fills the company
`internal-service` with customers, products, orders and events. The service
token signs in as that company, so the dashboard has something to show. The
dates in the seed are relative to today, so the data always sits in the last
months.

## Checking the deployment

```bash
# the health endpoints
curl https://stockroom-edge-gateway.meenathemes.workers.dev/health
curl https://learn-mcp-ui-dashboard.meenathemes.workers.dev/health

# the tools, with the service token
curl -X POST https://stockroom-edge-gateway.meenathemes.workers.dev/mcp \
  -H "authorization: Bearer $SERVICE_TOKEN" \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "mcp-protocol-version: 2025-11-25" \
  -H "mcp-method: tools/list" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# a real OAuth token
curl -X POST https://stockroom-auth-server.meenathemes.workers.dev/token \
  -H "content-type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&client_id=stockroom-cli&client_secret=stockroom-secret&scope=mcp:tools"
```

The browser origin has to be in `ALLOWED_ORIGINS` of the dashboard, the
gateway and the Stockroom. The list holds the Pages shell and the dashboard
worker, plus `http://127.0.0.1:8830` for local development.
