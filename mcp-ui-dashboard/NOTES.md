# Standalone MCP UI dashboard - implementation notes

## What this is

The MCP Apps panel from Claw (`claw/mcp_ui/index.html` and `claw/mcp_ui/app.js`)
rebuilt as a standalone browser app. The original panel had two paths: inside
an MCP Apps host it called the host bridge, and in a plain browser it fell back
to Claw's own `/api/chat` endpoint. That fallback is what tied the panel to
Claw.

This version replaces it with a real MCP client:

- The browser talks to any MCP server over Streamable HTTP.
- The server URL and the bearer token are the only configuration.
- Tools are discovered with `tools/list` and called with `tools/call`.
- Widget resources (`ui://...`) are rendered in an iframe and receive the
  structured result through `postMessage`.

Nothing in this folder imports Claw code, and no server side is required for
the dashboard to work.

## Layout

```
mcp-ui-dashboard/
  public/
    index.html          the dashboard shell
    app.js              the browser client (McpClient + UI wiring)
    styles.css          the theme (light and dark)
    widgets/            the widget documents rendered in the iframe
  src/
    index.ts            the Worker: static assets + a demo MCP server on /mcp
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
- **Widgets.** A tool result with `_meta["ui/resourceUri"]` is rendered in
  `#widget-frame`. The `ui://host/name.html` URI is mapped to `/widgets/name.html`
  on the dashboard origin; absolute URLs are used as they are.
- **The demo server.** `/mcp` exposes five tools (`dashboard_summary`,
  `dashboard_orders`, `dashboard_events`, `ask`, `whoami`) and three widget
  resources, so the dashboard can be demonstrated, tested and deployed without
  any other service.
- **The host bridge.** When the page runs inside an MCP Apps host, it still
  connects to `globalThis.MCPApps` and follows the host theme; the direct MCP
  client stays available as the fallback.

## Testing

```bash
cd mcp-ui-dashboard
npm test          # 14 unit tests
npm run test:e2e  # 8 e2e checks
```

The unit tests cover the Worker routes (the shell, the client script, the
widgets, the health check), the demo MCP server (tools, widget metadata,
resources) and the browser client (request building, JSON and SSE parsing,
tool result parsing, schema handling). The e2e suite boots `wrangler dev` and
checks the same paths over real HTTP, including a real MCP call.

## Production notes

- Serve the dashboard over HTTPS; the MCP servers it talks to expect a secure
  context for their bearer tokens.
- The bearer token stays in the browser. Do not ship a shared admin token to
  the page; use a token that belongs to the signed-in user.
- The demo MCP server is for demonstration only. Remove `/mcp` from the Worker
  (or point `run_worker_first` elsewhere) when you deploy the dashboard as a
  pure static app.
