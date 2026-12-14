# Step 02 notes

Live `/mcp` URL: **not deployed yet** — after deploying, paste
`https://learn-mcp-step-02.<your-subdomain>.workers.dev/mcp` here.

**Done when:** the model can create, list, fetch and delete account notes
stored in Workers KV, with precise schemas, structured output, useful errors
and no note state kept in Worker memory.

## What this server does

A stateless remote MCP server on Cloudflare Workers with a notes toolset:

| Tool | Purpose | Kind | Return |
| --- | --- | --- | --- |
| `list_notes` | Browse notes newest first, optionally filtered by `tag` and capped by `limit` | read-only | `{ notes, count, total }` |
| `get_note` | Fetch one note by UUID | read-only | `{ note }` |
| `create_note` | Save a customer interaction and return its new UUID | write | `{ note }` |
| `delete_note` | Permanently remove one note by UUID | destructive | `{ deleted: true, note }` |

Every tool has a `title`, a description that says when to use it, and a Zod
input schema. `list_notes` and `get_note` set `readOnlyHint: true`.
`delete_note` sets `destructiveHint: true`. `create_note` is a write tool but
not destructive. All four set `openWorldHint: false` because they only touch
this Worker's KV namespace.

Claude uses these hints when choosing permissions: read-only tools can be
auto-approved, while a destructive tool such as `delete_note` should get a
confirmation prompt. ChatGPT uses the same annotations to label tools and
decide when to ask before acting. The exact UI differs by client, so the hints
are advisory rather than a substitute for auth.

Notes are stored under keys such as `note:<uuid>` in the `NOTES` KV namespace.
A note is `{ id, customer, title, body, tag, createdAt }`, where `tag` is one
of `sales`, `support`, `billing` or `other`.

## Why Workers KV, not Worker memory

Cloudflare may run many copies of the Worker and may evict any copy at any
time. A note created in one copy's memory would not be visible to another copy,
and `list_notes` would return different results depending on which copy
answered. The note would also disappear when that copy shut down. KV is shared
storage that every copy can read, so notes survive across requests and
instances. KV is eventually consistent, which is fine for account notes.

## Why the server stays stateless

`createMcpHandler` is created once at module level. It calls `createServer()`
for every request, and `createServer()` reads `env.NOTES` for that request.
No note or request data is stored in module scope. If the `McpServer` were
created once at module level, concurrent requests would share one server and
transport, and request-specific state could leak between callers.

## Bad design vs good design

The deliberately bad version is in `src/bad-tool-example.ts`. It defines a tool
called `save` with:

- no title or description, so the model has to guess what it does;
- one loose `data: z.any()` input, so it accepts anything and cannot validate
  a customer, title, body or tag;
- no output schema and no returned ID, so the model cannot refer to the note
  it just saved;
- no annotations, so the host cannot tell whether it is safe.

The good `create_note` tool has a name that says exactly what it creates, a
description that says when to use it, a schema that requires `customer`,
`title` and `body` and restricts `tag` to four values, an output schema, and a
returned UUID. The model is therefore much more likely to choose
`create_note` for an account update, pass valid fields, and use the returned ID
for `get_note` or `delete_note`.

## Run locally

```bash
cd step-02-tool-design
npm install
npm run dev
```

Wrangler prints the local URL (normally `http://localhost:8787/mcp`). The KV
binding is local during `wrangler dev`, so the placeholder namespace ID in
`wrangler.jsonc` is enough for local work.

## Create the KV namespace

The checked-in `wrangler.jsonc` uses the placeholder ID
`00000000000000000000000000000000` so local development and tests work without
a Cloudflare login. Before deploying, create a real namespace:

```bash
npx wrangler kv namespace create NOTES
```

Copy the `id` from the output and replace the placeholder in the
`kv_namespaces` entry in `wrangler.jsonc`. Wrangler can also do the edit for
you:

```bash
npx wrangler kv namespace create NOTES --update-config --binding NOTES
```

## Test and type-check

```bash
npm test
npm run typecheck
```

`test/server.test.ts` covers the tool list and annotations, create/get with the
default tag, newest-first listing, tag filtering, the `limit` cap, delete and
missing-note errors, invalid input, and 20 concurrent creates. The concurrency
test checks that all 20 notes land in KV with their own IDs and content.

## Inspect it

```bash
npx @modelcontextprotocol/inspector
```

Choose **Streamable HTTP**, enter the local `/mcp` URL, connect, list the tools,
then create a note and use its returned UUID with `get_note` and `delete_note`.

CLI checks:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:8787/mcp \
  --transport http --method tools/list

npx @modelcontextprotocol/inspector --cli http://localhost:8787/mcp \
  --transport http --method tools/call --tool-name create_note \
  --tool-arg customer="Karachi Foods" \
  --tool-arg title="Price list request" \
  --tool-arg body="Called Ali; wants a price list on Friday." \
  --tool-arg tag=sales

npx @modelcontextprotocol/inspector --cli http://localhost:8787/mcp \
  --transport http --method tools/call --tool-name list_notes \
  --tool-arg tag=sales
```

The verified local run used port `8789` because `8787` was occupied.

## Deploy

```bash
npx wrangler login
npx wrangler kv namespace create NOTES
# put the returned id in wrangler.jsonc
npm run deploy
```

Wrangler prints the deployed URL. The MCP endpoint is that URL plus `/mcp`.
Copy it into the line at the top of this file.

## Five prompts for testing tool selection

1. "Save a note for Karachi Foods: Ali wants a price list on Friday. Tag it sales."
2. "Show me the sales notes."
3. "Fetch note `<uuid>` and read me the full note."
4. "Delete the note about the price list, but only if it still exists."
5. "What notes do we have for Lahore Traders?"

The model should call `create_note`, `list_notes`, `get_note`, `delete_note`
and `list_notes` (then filter the text) respectively. A vague `save` tool like
the one in `src/bad-tool-example.ts` would make choices 1 and 4 much less
reliable.

## Connect Claude and ChatGPT

- **claude.ai / Claude Desktop:** Settings → Connectors → Add custom connector,
  paste the deployed `/mcp` URL, save, then try the prompts above.
- **ChatGPT:** enable custom MCP servers (ChatGPT Plugins / developer mode),
  add the same `/mcp` URL, then try the same prompts.

Step 2 still has no auth, so there is no sign-in screen yet. That arrives in
step 4.

## Reflection

Draft — rewrite these three lines in your own words before you commit.

- What I learned: A tool's name, description, schema, output and annotations
  are its interface to the model, and KV makes notes survive across Worker
  instances.
- What was hard and how I got past it: Keeping one note shape consistent
  through input validation, KV storage and structured output; I used shared
  Zod schemas and checked the real MCP Inspector responses.
- What I will learn next on my own: How resources and prompts expose the same
  notes in different ways, and when each primitive is the right choice.

## Automated tests added in this build

```bash
cd step-02-tool-design
npm test          # 6 unit tests in the Workers runtime
npm run test:e2e  # boots wrangler dev and drives /mcp over Streamable HTTP
```

The e2e suite lists the four note tools, creates a note, lists and filters it,
reads it back, checks the not-found and invalid-UUID error paths, and deletes it
again.
