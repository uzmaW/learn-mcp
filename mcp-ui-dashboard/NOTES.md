# Standalone MCP UI dashboard - implementation notes

## What this is

The MCP Apps panel from Claw (`claw/mcp_ui/index.html` and `claw/mcp_ui/app.js`)
rebuilt as a standalone browser app. The original panel had two paths: inside
an MCP Apps host it called the host bridge, and in a plain browser it fell back
to Claw's own `/api/chat` endpoint. That fallback is what tied the panel to
Claw.

This version talks to the **real Stockroom MCP server** through a thin gateway:

- The browser calls `/api/mcp` on the dashboard Worker.
- The gateway forwards the JSON-RPC request to the Stockroom MCP server and
  returns the answer unchanged.
- Tools are discovered with `tools/list` and called with `tools/call`.
- Widget resources (`ui://stockroom/*.html`) are resolved by the gateway at
  `/api/widgets/<name>.html` and rendered in an iframe that receives the
  structured result through `postMessage`.

Nothing in this folder imports Claw code.

## Layout

```
mcp-ui-dashboard/
  public/
    index.html          the dashboard shell
    app.js              the browser client (McpClient + UI wiring)
    styles.css          the theme (light and dark)
  src/
    index.ts            the Worker: static assets + the MCP gateway
  test/dashboard.test.ts  unit tests (Workers runtime)
  e2e/                  end-to-end suite
```

## Implementation notes

- **One request shape.** `buildRequest` adds the protocol version, the client
  info and the client capabilities to `_meta`, which is what the stateless MCP
  handlers expect.
- **SSE aware.** `readJsonRpc` reads a JSON body or the last JSON-RPC frame of
  a `text/event-stream` response, so the client works with both server styles.
- **The `mcp-name` header.** Requests that carry a tool name or a resource URI
  also send the matching `mcp-name` header, which the server checks against the
  body.
- **The gateway keeps the headers.** `requestHeaders` forwards
  `mcp-protocol-version`, `mcp-method` and `mcp-name`, so the upstream server
  sees the same request metadata the browser sent.
- **The gateway holds the token.** The browser never sees the upstream bearer
  token. `MCP_UPSTREAM_TOKEN` is the service token; a token sent by the browser
  in `Authorization` wins over it, so a signed-in user keeps their own identity.
- **Widgets.** A tool result with `_meta["ui/resourceUri"]` is rendered in
  `#widget-frame`. The `ui://host/name.html` URI is mapped to
  `/api/widgets/name.html` on the dashboard origin; absolute URLs are used as
  they are.
- **One round trip for the dashboard.** `/api/dashboard` calls
  `get_sales_summary`, `list_orders`, `list_recent_events` and `get_plan_usage`
  in parallel and returns the four structured results.
- **The host bridge.** When the page runs inside an MCP Apps host, it still
  connects to `globalThis.MCPApps` and follows the host theme; the direct MCP
  client stays available as the fallback.

## Configuration

| Variable | Meaning |
| --- | --- |
| `MCP_UPSTREAM_URL` | The Stockroom MCP endpoint (default `https://stockroom-sales.meenathemes.workers.dev/mcp`). |
| `MCP_UPSTREAM_TOKEN` | The service token the gateway uses when the browser sends none. |
| `MCP_UPSTREAM_AUDIENCE` | The audience the upstream expects; published by `/api/config`. |
| `MCP_CACHE_TTL` | Cache lifetime in seconds for gateway responses. |

## Testing

```bash
cd mcp-ui-dashboard
npm test          # 19 unit tests
npm run test:e2e  # 10 e2e checks
```

The unit tests cover the Worker routes (the shell, the client script, the
health check, the configuration), the gateway (forwarding, token precedence,
error status, widget resolution, the aggregate) and the browser client (request
building, JSON and SSE parsing, tool result parsing, schema handling). The e2e
suite boots the Stockroom MCP server from `step-21-capstone-mcp-app` and the
dashboard gateway, then drives the gateway over real HTTP: a real `tools/list`,
a real `tools/call`, a real widget resource and the aggregate endpoint.

## Production notes

- Serve the dashboard over HTTPS; the MCP servers it talks to expect a secure
  context for their bearer tokens.
- Set `MCP_UPSTREAM_TOKEN` as a secret, never as a plain variable.
- The Stockroom MCP server must allow the dashboard origin (CORS) when the
  browser talks to it directly. Through this gateway the browser only talks to
  the dashboard origin, so no cross-origin call is made.
- `run_worker_first` covers `/api/*`, so the static assets never shadow the
  gateway routes.
