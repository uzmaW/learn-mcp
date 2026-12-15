# The Stockroom platform: a distributed system of independent units

This folder holds the Stockroom platform as **independent working units**. Each
unit owns one responsibility, runs on its own, has its own tests and its own
deployable Worker, and talks to the others over HTTP with a shared contract.
Nothing in one unit imports code from another.

```
                 browser (static assets)
                        │  fetch + Authorization
                        ▼
        ┌───────────────────────────────┐
        │ mcp-ui-dashboard  (root)      │  BFF for the browser: keeps the
        │  /api/mcp, /api/widgets/*      │  token server-side, renders widgets
        └───────────────┬───────────────┘
                        │ MCP over HTTP
                        ▼
        ┌───────────────────────────────┐
        │ edge-gateway                  │  API gateway: CORS, token check,
        │  CORS + OAuth + routing       │  rate limit, request id
        └───────────────┬───────────────┘
                        │ MCP over HTTP
                        ▼
        ┌───────────────────────────────┐
        │ stockroom-mcp-server          │  the Stockroom MCP server: tools,
        │  /mcp, /api/*, /ui/*           │  widgets, D1, KV, DO, Queues
        └───────────────┬───────────────┘
                        │ token issuer, JWKS, introspection
                        ▼
        ┌───────────────────────────────┐
        │ auth-server                   │  OAuth 2.1: authorize, token,
        │  /authorize, /token, /jwks    │  jwks, introspect, metadata
        └───────────────────────────────┘

        ┌───────────────────────────────┐
        │ claw-client (clients/)         │  a first-party client that talks
        │  MCP client + CLI              │  to the gateway like any other
        └───────────────────────────────┘
```

## The units

| Unit | Folder | Responsibility | Deployable |
| --- | --- | --- | --- |
| MCP UI dashboard | `../mcp-ui-dashboard` | The browser front end and a backend-for-frontend that keeps the upstream token out of the browser. | `learn-mcp-ui-dashboard` |
| Edge gateway | `services/edge-gateway` | The single front door: CORS, token validation, rate limiting, request ids, routing to the MCP server. | `stockroom-edge-gateway` |
| Stockroom MCP server | `services/stockroom-mcp` | The business MCP server: tools, widgets, REST surface, data stores. | `stockroom-mcp-server` |
| Auth server | `services/auth-server` | The OAuth 2.1 authorization server: codes, tokens, JWKS, introspection, metadata. | `stockroom-auth-server` |
| Claw client | `clients/claw-client` | A first-party MCP client and CLI that authenticates with OAuth and calls the gateway. | a library and a CLI |
| Contracts | `packages/contracts` | The one definition of the shared names: header names, tool names, widget URIs, error codes, CORS headers, OAuth paths. | a source file, not a runtime unit |

## CORS and OAuth are two different things

Adding CORS to a server does **not** weaken OAuth, and OAuth does **not**
replace CORS. They answer different questions.

- **OAuth answers "who is allowed to call this, and what may they do?"** The
  server still checks the bearer token, its signature, its issuer, its
  audience, its expiry and its scopes on every call. A browser that can reach
  the endpoint still gets a `401` without a valid token.
- **CORS answers "may a browser on this origin read the answer?"** Without CORS
  headers the browser hides the response from the page's JavaScript, even
  though the server answered. CORS never grants access to data; it grants
  *visibility* of an answer the server was willing to give.
- **The dangerous mistake is treating CORS as authentication.** It is not. A
  `Access-Control-Allow-Origin: *` header on a protected endpoint does not
  leak data to a browser: the browser still cannot attach the victim's
  `Authorization` header to a cross-origin request without a preflight, and
  the server still rejects an absent or invalid token. What CORS *does* change
  is which origins may send credentials and read responses, so the allow list
  is a security decision, not a formality.

This platform uses both, in the right places:

- The **Stockroom MCP server** and the **edge gateway** both answer a
  preflight (`OPTIONS`) for the origins in `ALLOWED_ORIGINS` and add the CORS
  headers to every response. An unknown origin gets `403` and no
  `Access-Control-Allow-Origin` header.
- The **Stockroom MCP server** validates the OAuth token itself, so it stays
  safe when it is reached directly, without the gateway in front of it.
- The **edge gateway** validates the token before the request reaches the
  server, so an unauthenticated or rate-limited request never spends a server
  invocation.
- The **dashboard** is a BFF: the browser calls the dashboard's own origin,
  the dashboard calls the gateway with a service token, and the token never
  reaches the page.

## The system patterns this platform uses

| Pattern | Where | Why |
| --- | --- | --- |
| **API gateway** | `edge-gateway` | One public front door. CORS, authentication, rate limiting and request ids live here, so the business server stays about the business. |
| **Backend for frontend (BFF)** | `mcp-ui-dashboard` | The browser's needs (no token in the page, widgets inlined, one aggregate call) differ from a client's needs. The BFF keeps the browser contract small and secret-free. |
| **Ports and adapters (hexagonal)** | every unit | The core logic takes its I/O through a port (`FetchLike`, `Env`), so the tests drive it with a fake and never with the network. |
| **Token introspection and JWKS validation** | gateway, MCP server | The resource server checks the token itself (JWKS signature check, with introspection as the fallback) instead of trusting the caller. |
| **Contract first, drift check** | `packages/contracts` + `scripts/sync-contracts.mjs` | The units stay independent (no cross-imports), and `scripts/check-contracts.mjs` fails if a copy drifts. |
| **Service-to-service by service binding or URL** | gateway → MCP server | In production the gateway uses a Cloudflare service binding (no DNS, no public exposure); in local development it uses the URL. The code path is the same. |
| **Stateless MCP handler** | `stockroom-mcp-server` | The MCP server is stateless per request, as the 2026-07-28 spec requires. Long work goes to Queues and Workflows, never into a request. |
| **Rate limiting at the edge** | gateway | A fixed window per client in Workers KV. The counter is outside the business server, so a flood never reaches the data. |
| **Structured observability** | gateway | Every request logs one JSON line (`requestId`, method, path, status, duration). The same `x-request-id` travels to the upstream and back to the browser. |
| **Health checks** | every unit | `/health` answers on each unit, so a deployment can be checked without a token. |
| **Graceful degradation** | dashboard, MCP server | A failing upstream becomes a clear JSON error with a status code, never an opaque crash. |

## Trust boundaries

1. **The browser is untrusted.** It may call the dashboard's origin and the
   gateway's origin. It gets nothing without a valid token.
2. **The gateway is the policy enforcement point.** It checks the token, the
   scope and the rate limit before anything else. It accepts three kinds of
   token: the service token, an OAuth token it verifies against the JWKS, and
   a Stockroom session token, which it hands to the MCP server to identify
   (`/api/auth/me`) instead of reading the session table itself.
3. **The MCP server trusts the token, not the network.** It verifies the
   signature against the authorization server's JWKS, so a caller cannot skip
   the gateway by reaching the server directly.
4. **The authorization server holds the secrets.** Client secrets are stored
   as SHA-256 hashes, the signing key lives in D1, and the token endpoint is
   the only place that mints tokens.
5. **One tenant per request.** The company comes from the verified token, and
   every data path is scoped to it. The token never carries a company the
   caller can choose in the request body. A Stockroom session token names the
   company through the membership, so a person with two memberships still sees
   one company per request.

## The shared contract

`packages/contracts/src/index.ts` is the single definition of:

- the MCP envelope header names (`mcp-protocol-version`, `mcp-method`,
  `mcp-name`, `mcp-session-id`),
- the Stockroom tool names and the `ui://stockroom/*.html` widget URIs,
- the error codes every unit returns (`unauthorized`, `forbidden`,
  `rate_limited`, `not_found`, `upstream_error`),
- the CORS header names and the allowed request headers,
- the OAuth paths (`/authorize`, `/token`, `/jwks`, `/introspect`) and the
  metadata documents.

Each unit carries its own copy in `src/contracts.ts`, so no unit needs the
others to build. `node platform/scripts/check-contracts.mjs` fails when a copy
drifts, and `node platform/scripts/sync-contracts.mjs` copies the canonical
file again. This is the same idea as an OpenAPI lint in CI, with a contract
small enough to read in one sitting.

## The request paths

**A browser call (through the dashboard and the gateway):**

```
browser ──POST /api/mcp──▶ dashboard ──POST /mcp──▶ gateway ──POST /mcp──▶ Stockroom
          (no token)       (service token)           (checks token, CORS,     (checks the token
                                                            rate limit)         again, then the tools)
```

**A first-party client call (the claw client):**

```
claw-client ──POST /token──▶ auth-server      (client credentials grant)
claw-client ──POST /mcp────▶ gateway ──POST /mcp──▶ Stockroom
             (bearer token)  (checks the token)      (checks the token again)
```

**A browser call straight to the MCP server (no dashboard):**

```
browser ──OPTIONS /mcp──▶ Stockroom   (preflight: 204 for an allowed origin, 403 otherwise)
browser ──POST /mcp─────▶ Stockroom   (the browser attaches its own bearer token)
```

The last path is why the Stockroom server needs CORS and its own token check:
a server that is reachable from a browser must be safe on its own.

## Running the whole platform locally

Each unit is independent; this is the order that works.

```bash
# 1. The authorization server
cd platform/services/auth-server
npm install
npm run db:migrate:local
npm run dev                       # http://127.0.0.1:8840

# 2. The Stockroom MCP server
cd platform/services/stockroom-mcp
npm install
npm run db:migrate:local
npm run dev -- --var OAUTH_ISSUER:http://127.0.0.1:8840 \
               --var OAUTH_AUDIENCE:http://127.0.0.1:8840 \
               --var ALLOWED_ORIGINS:http://127.0.0.1:8830   # http://127.0.0.1:8821

# 3. The edge gateway
cd platform/services/edge-gateway
npm install
npm run dev -- --var UPSTREAM_URL:http://127.0.0.1:8821/mcp \
               --var OAUTH_ISSUER:http://127.0.0.1:8840 \
               --var OAUTH_AUDIENCE:http://127.0.0.1:8840 \
               --var ALLOWED_ORIGINS:http://127.0.0.1:8830   # http://127.0.0.1:8850

# 4. The dashboard
cd mcp-ui-dashboard
npm install
npm run dev -- --var MCP_UPSTREAM_URL:http://127.0.0.1:8850/mcp   # http://127.0.0.1:8830
```

Then, from `platform/clients/claw-client`:

```bash
OAUTH_ISSUER=http://127.0.0.1:8840 \
OAUTH_CLIENT_ID=stockroom-cli \
OAUTH_CLIENT_SECRET=stockroom-secret \
npm start -- --url http://127.0.0.1:8850/mcp
```

## Testing the whole platform

```bash
cd platform
node e2e/run.mjs        # boots the four servers and drives the real chain
```

The platform end-to-end test applies the D1 migrations, boots the
authorization server, the Stockroom MCP server, the edge gateway and the
dashboard, then checks the whole path: a token from the authorization server, a
tool call through the gateway, a `401` without a token, a CORS preflight for an
allowed origin, a refused preflight for an unknown one, the Stockroom server
refusing an anonymous call, the dashboard reaching the gateway, and the claw
client listing and calling tools.

Each unit also has its own unit tests:

```bash
cd platform/services/auth-server && npm test
cd platform/services/edge-gateway && npm test
cd platform/services/stockroom-mcp && npm test
cd platform/clients/claw-client && npm test
```

## Deployment notes

- The **gateway** is the only public entry point in production. The Stockroom
  MCP server and the authorization server stay private, reached by service
  binding where possible.
- `ALLOWED_ORIGINS` is a comma-separated list. There is no wildcard: a
  wildcard with credentials is a security bug, and without credentials it
  still allows any site to drive the endpoint from a browser.
- Client secrets and the upstream token are secrets (`wrangler secret put`),
  never plain variables.
- The dashboard's `MCP_UPSTREAM_TOKEN` is the service token of the gateway.
  Keep it out of the browser: the browser only ever sees the dashboard's own
  origin.
- Every unit answers `/health` without a token, so a deployment check never
  needs a credential.
