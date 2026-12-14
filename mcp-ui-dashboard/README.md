# Standalone MCP UI dashboard

A browser-deployable dashboard that talks to **any** MCP server over Streamable
HTTP. It is the standalone port of the MCP Apps panel that used to live inside
Claw: same shell, same quick actions, same widget preview, but it no longer
needs Claw, its chat API or its agent.

```
┌───────────────────────────┐        ┌──────────────────────────────┐
│ browser (static assets)   │  MCP   │ any MCP server               │
│  - server url + token     │───────▶│  - tools/list                │
│  - tool list              │        │  - tools/call                │
│  - chat box               │◀───────│  - resources/list + read     │
│  - widget iframe          │        │  - ui://... widgets          │
└───────────────────────────┘        └──────────────────────────────┘
```

## What it does

- **Connect**: point it at an MCP server URL and an optional bearer token. The
  settings are kept in the browser (`localStorage`), never sent anywhere else.
- **Tools**: `tools/list` fills the tool panel. Every tool gets a run button;
  the required arguments of the JSON schema are filled in for you.
- **Chat**: the message box calls the `ask` tool of the connected server. Any
  server that exposes an `ask` tool (the bundled demo server does) can be
  chatted with.
- **Widgets**: when a tool result carries `_meta["ui/resourceUri"]`, the widget
  document is rendered in an iframe and the structured result is posted into it
  with a `mcp:tool-result` message.
- **MCP Apps host**: opened inside an MCP Apps host, the page still connects to
  the MCP Apps bridge (`globalThis.MCPApps`) and follows the host theme.

## Run it locally

```bash
cd mcp-ui-dashboard
npm install
npm run dev        # http://127.0.0.1:8830
```

Open <http://127.0.0.1:8830> and the dashboard connects to the bundled demo
MCP server at `/mcp`.

## Point it at another server

```bash
cd step-21-capstone-mcp-app
npm run dev        # the Stockroom MCP server on http://127.0.0.1:8821/mcp
```

Then set the server field in the dashboard to
`http://127.0.0.1:8821/mcp` and the token to `test-token` (the local
development token of the Stockroom server). The Stockroom server answers the
same `tools/list` and `tools/call` calls, and its `ui://stockroom/*.html`
widgets render in the preview area.

## Deploy it

```bash
npm run deploy        # as a Worker with static assets
npm run deploy:pages  # as a Cloudflare Pages project
```

The Worker serves `public/` as static assets and answers MCP requests on
`/mcp`. The Pages deployment serves the same static files; point the dashboard
at any remote MCP server from the browser.

## Test

```bash
npm test           # Workers runtime unit tests (vitest)
npm run test:e2e   # boots wrangler dev and drives the page and the MCP server
npm run test:all   # both
```
