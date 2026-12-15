# Standalone MCP UI dashboard

A browser-deployable dashboard that reads the **real Stockroom MCP server**
over Streamable HTTP. It is the standalone port of the MCP Apps panel that used
to live inside Claw: same shell, same quick actions, same widget preview, but
it no longer needs Claw, its chat API or its agent.

```
┌───────────────────────────┐      HTTP     ┌──────────────────────────────┐
│ browser (static assets)   │   /api/mcp    │ dashboard gateway (Worker)   │
│  - server url + token     │──────────────▶│  - forwards JSON-RPC         │
│  - tool list              │               │  - keeps the token server-side│
│  - chat box               │◀──────────────│  - resolves ui:// widgets    │
│  - widget iframe          │               └──────────────┬───────────────┘
└───────────────────────────┘                              │ MCP
                                                            ▼
                                             ┌──────────────────────────────┐
                                             │ Stockroom MCP server         │
                                             │  - tools/list, tools/call    │
                                             │  - ui://stockroom/*.html      │
                                             └──────────────────────────────┘
```

## What it does

- **Connect**: the dashboard talks to its own gateway at `/api/mcp`. The server
  and token fields are only needed for a direct connection to another MCP
  server; the settings stay in the browser (`localStorage`).
- **Tools**: `tools/list` fills the tool panel. Every tool gets a run button;
  the required arguments of the JSON schema are filled in for you.
- **Chat**: the message box routes a question to the Stockroom tool that
  answers it (sales summary, orders, recent events, plan, identity, knowledge
  search).
- **Widgets**: when a tool result carries `_meta["ui/resourceUri"]`, the widget
  document is rendered in an iframe and the structured result is posted into it
  with a `mcp:tool-result` message.
- **MCP Apps host**: opened inside an MCP Apps host, the page still connects to
  the MCP Apps bridge (`globalThis.MCPApps`) and follows the host theme.

## Run it locally

```bash
cd step-21-capstone-mcp-app
npm run dev        # the Stockroom MCP server on http://127.0.0.1:8721/mcp
```

```bash
cd mcp-ui-dashboard
MCP_UPSTREAM_URL=http://127.0.0.1:8721/mcp \
MCP_UPSTREAM_TOKEN=test-token \
npm run dev        # the dashboard on http://127.0.0.1:8830
```

Open <http://127.0.0.1:8830>. The dashboard lists the Stockroom tools, calls
them and renders the `ui://stockroom/*.html` widgets.

## Configuration

| Variable | Meaning |
| --- | --- |
| `MCP_UPSTREAM_URL` | The MCP endpoint (default `https://stockroom-edge-gateway.meenathemes.workers.dev/mcp`). |
| `MCP_UPSTREAM_TOKEN` | The service token the gateway uses when the browser sends none. Set it as a secret. |
| `MCP_UPSTREAM_AUDIENCE` | The audience the upstream expects; published by `/api/config`. |
| `MCP_CACHE_TTL` | Cache lifetime in seconds for gateway responses. |
| `ALLOWED_ORIGINS` | The browser origins allowed to read the API, comma separated. |

A token sent by the browser in `Authorization` wins over `MCP_UPSTREAM_TOKEN`,
so a signed-in user keeps their own identity.

## Deploy it

```bash
npm run deploy        # as a Worker with static assets
npm run deploy:pages  # as a Cloudflare Pages project
```

The Worker serves `public/` as static assets and answers MCP requests on
`/api/mcp`. The Pages deployment serves the same static files and the same
API; `npm run deploy:pages` writes `public/config.js` with the endpoint the
shell calls first.

The live dashboard:

| Piece | Address |
| --- | --- |
| The shell on Cloudflare Pages | `https://mcp-ui-dashboard.meenathemes.workers.dev` |
| The API worker | `https://learn-mcp-ui-dashboard.meenathemes.workers.dev` |

The deployed dashboard calls the gateway through the `MCP_GATEWAY` service
binding, because a worker cannot fetch a `workers.dev` address from inside a
worker. Local development keeps using the plain fetch.

The browser origin has to be in `ALLOWED_ORIGINS` of the dashboard, the
gateway and the Stockroom.

## Test

```bash
npm test           # Workers runtime unit tests (vitest)
npm run test:e2e   # boots the Stockroom server and the gateway, then drives them
npm run test:all   # both
```
