# Step 01 notes

Live `/mcp` URL: **not deployed yet** — run the deploy steps below and paste the
`https://learn-mcp-step-01.<your-subdomain>.workers.dev/mcp` URL here.

## What this server does

A stateless remote MCP server on Cloudflare Workers with two tools:

- `greet` — returns a friendly greeting for a name.
- `get_time` — returns the current time, optionally in an IANA time zone.

The Worker serves Streamable HTTP at `/mcp`. `createMcpHandler` from
`agents/mcp/server` is created once at module level. It calls the factory
`createServer()` for every request, so the `McpServer` instance and its tools
are fresh each time and nothing about one request is kept in module scope.

If `new McpServer(...)` were created once at module level instead, every
request would connect that same server object to a new per-request transport.
Concurrent requests would race over the transport binding, and request-scoped
values (client capabilities, auth info, progress tokens) could leak between
callers. The factory gives each exchange its own server instance.

## Run locally

```bash
cd step-01-hello-world
npm install
npm run dev
```

Wrangler prints the local URL (normally `http://localhost:8787/mcp`). Keep the
terminal open while testing.

## Inspect it

Interactive Inspector:

```bash
npx @modelcontextprotocol/inspector
```

Choose **Streamable HTTP**, enter the local `/mcp` URL, connect, list the tools
and call `greet` with a name.

CLI checks:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:8787/mcp \
  --transport http --method tools/list

npx @modelcontextprotocol/inspector --cli http://localhost:8787/mcp \
  --transport http --method tools/call \
  --tool-name greet --tool-arg name=Ada
```

## Test and type-check

```bash
npm test
npm run typecheck
```

`test/server.test.ts` sends modern `2026-07-28` JSON-RPC requests with the
per-request `_meta` envelope. The last test fires 20 concurrent `greet` calls
with different names and checks that every response carries its own name, which
would fail if the server shared one `McpServer` instance between requests.

## Deploy

```bash
npx wrangler login
npm run deploy
```

Wrangler prints the deployed URL. The MCP endpoint is that URL plus `/mcp`.
Copy it into the line at the top of this file.

## Connect Claude and ChatGPT

- **claude.ai / Claude Desktop:** Settings → Connectors → Add custom connector,
  paste the deployed `/mcp` URL, save, then ask: “Use greet to say hello to Ada.”
- **ChatGPT:** enable custom MCP servers (ChatGPT Plugins / developer mode),
  add the same `/mcp` URL, then ask the same question.

Step 1 has no auth, so there is no sign-in screen yet. That arrives in step 4.

## Reflection

Draft — rewrite these three lines in your own words before you commit.

- What I learned: A remote MCP server is a stateless HTTP service on Workers;
  `createMcpHandler` builds a fresh `McpServer` for every request so callers
  cannot share request state.
- What was hard and how I got past it: The 2026-07-28 per-request `_meta`
  envelope and the missing `Host` header in direct Workers tests; I checked the
  SDK types, the response body, and the MCP Inspector output to confirm.
- What I will learn next on my own: How to design better tools and resources,
  then add OAuth sign-in with companies and roles.

## Automated tests added in this build

```bash
cd step-01-hello-world
npm test          # 4 unit tests in the Workers runtime
npm run test:e2e  # boots wrangler dev and drives /mcp over Streamable HTTP
```

The e2e suite starts a real `wrangler dev` server on port 8801, lists the
tools, calls `greet` five times in parallel to prove the server keeps no
state between requests, checks `get_time` for a valid and an invalid zone, and
checks that a missing required argument is a validation error.
