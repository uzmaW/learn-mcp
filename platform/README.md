# The Stockroom platform

The platform as **independent working units**: an OAuth 2.1 authorization
server, an edge gateway with CORS, the Stockroom MCP server, the browser
dashboard and the claw client. Each unit runs, tests and deploys on its own.

Read [`docs/architecture.md`](docs/architecture.md) for the system map, the
system patterns, the trust boundaries and the request paths. Read
[`docs/deployment.md`](docs/deployment.md) for the live addresses, the
resources, the secrets and the deploy order.

The platform is live:

| Piece | Address |
| --- | --- |
| Auth server | `https://stockroom-auth-server.meenathemes.workers.dev` |
| Stockroom MCP | `https://stockroom-mcp-server.meenathemes.workers.dev/mcp` |
| Edge gateway | `https://stockroom-edge-gateway.meenathemes.workers.dev/mcp` |
| Dashboard API | `https://learn-mcp-ui-dashboard.meenathemes.workers.dev` |
| Dashboard shell (Cloudflare Pages) | `https://mcp-ui-dashboard.meenathemes.workers.dev` |

## Layout

```
platform/
  docs/architecture.md          the system design: units, patterns, boundaries
  docs/deployment.md            the runbook: addresses, resources, deploy order
  packages/contracts/           the one definition of the shared names
  services/
    auth-server/                OAuth 2.1: authorize, token, jwks, introspect
    edge-gateway/               CORS, token validation, rate limit, routing
    stockroom-mcp/              the Stockroom MCP server (tools, widgets, data)
  clients/
    claw-client/                an MCP client and CLI that authenticates
  e2e/                          the end-to-end test of the whole chain
  scripts/                      the contract drift check
```

## The units at a glance

| Unit | Port | Tests | Command |
| --- | --- | --- | --- |
| `services/auth-server` | 8840 | 12 | `npm test` |
| `services/edge-gateway` | 8850 | 15 | `npm test` |
| `services/stockroom-mcp` | 8821 | 72 | `npm test` |
| `clients/claw-client` | - | 7 | `npm test` |
| the whole platform | - | 12 checks | `node e2e/run.mjs` |

## The commands

```bash
# One unit
cd services/auth-server
npm install
npm run dev
npm test

# The contract drift check
node platform/scripts/check-contracts.mjs

# The whole chain
cd platform
node e2e/run.mjs
```

## The rules the units follow

- **No unit imports another unit's code.** The shared names live in
  `packages/contracts` and are copied into each unit; the drift check keeps
  the copies identical.
- **No unit trusts the network.** A token is verified against the
  authorization server's JWKS, and the Stockroom MCP server verifies it again
  when it is reached directly.
- **CORS is a policy, not a formality.** The allowed origins are listed, an
  unknown origin gets `403`, and there is no wildcard.
- **Everything answers a health check.** `/health` needs no credential.
- **Every request carries a request id.** The gateway sets `x-request-id`,
  forwards it and logs it as one JSON line.
- **Worker to worker calls use service bindings.** A worker cannot fetch a
  `workers.dev` address from inside a worker, so the deployed units call each
  other through a binding and keep the plain fetch for local development.
