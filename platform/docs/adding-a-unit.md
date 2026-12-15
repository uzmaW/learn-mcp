# Adding a unit to the platform

This is the recipe the platform itself was built with. Follow it and a new unit
stays independent: it can be tested, run and deployed on its own, and the
others need to know nothing about it.

## The rules

1. **One responsibility.** A unit owns one thing: the gateway owns the front
   door, the auth server owns the tokens, the Stockroom server owns the
   business, the client owns the calling.
2. **No unit imports another unit.** Not even a helper. If two units need the
   same name, it belongs in the contract.
3. **The contract is copied, not imported.** `packages/contracts/src/index.ts`
   is the one definition. Each unit keeps its own `src/contracts.ts`, and
   `node platform/scripts/check-contracts.mjs` fails when a copy drifts.
   `node platform/scripts/sync-contracts.mjs` copies it again.
4. **The core talks to ports.** The logic takes its I/O through a port
   (`FetchLike`, an MCP client interface, a clock), so the tests drive it with
   a fake and never with the network.
5. **A unit is deployable on its own.** Its own `package.json`, its own
   `wrangler.jsonc`, its own `tsconfig.json`, its own `vitest.config.ts`, its
   own tests, its own `/health`.
6. **No secrets in the repository.** Tokens arrive as environment variables or
   as `wrangler secret put` values.
7. **Nothing is deployed without being asked.** `npm run dev` is local;
   `npm run deploy` publishes a URL.

## The steps

### 1. Decide the boundary first

Write down, in one sentence, what the unit does **not** do. "The agent turns a
user's message into Stockroom tool calls; it never stores state and never
touches the database." The sentence is the design.

### 2. Create the folder

```
platform/<services|clients>/<unit-name>/
  package.json
  tsconfig.json
  vitest.config.ts
  wrangler.jsonc      (a Worker unit only)
  src/
    contracts.ts      (a copy of packages/contracts/src/index.ts)
    <core>.ts         (the logic, behind ports)
    <adapter>.ts      (the HTTP or CLI adapter)
  test/
    <unit>.test.ts
  README.md
```

Then copy the contract and install:

```bash
cd platform/<services|clients>/<unit-name>
cp ../../packages/contracts/src/index.ts src/contracts.ts
npm install
```

### 3. Write the core behind a port

```ts
export interface McpPort {
  listTools(): Promise<Array<{ name: string; description?: string }>>;
  callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
}
```

The core never imports `fetch`, a database or a Worker binding. The adapter
builds the port and hands it to the core. That is what makes the unit testable
without a network and replaceable without a rewrite.

### 4. Write the tests first

- Core tests use a fake port: no network, no database, fast.
- Adapter tests use the Workers runtime (`SELF.fetch`) when the unit is a
  Worker, or a plain Node test when it is a library or a CLI.

### 5. Wire it into the platform

- Add the unit to `scripts/steps.json` with its own `id`, `dir`, `branch`,
  `unit` and (optionally) `e2e`, so the regression runs it.
- If the unit takes part in a request path, boot it in `platform/e2e/run.mjs`
  and add a check to `platform/e2e/checks.mjs` that proves the whole path.
- Update `platform/docs/architecture.md`: the unit table, the system map and
  the request paths.

### 6. Run everything

```bash
cd platform/<services|clients>/<unit-name> && npm test
cd platform && node e2e/run.mjs
cd /mnt/workingdir/piaic_projects/mcp-learn-done && node scripts/regression.mjs --all
```

## The independence test

A unit is independent when all of these hold:

```bash
# 1. It does not reach outside the platform.
rg -n "piaic_projects/claw" platform --glob '!node_modules' --glob '!*.md'

# 2. It does not import another unit.
rg -n "from \"\.\./\.\./" platform --glob '*.ts' --glob '!node_modules'

# 3. It builds and tests on its own.
cd platform/<unit> && npm install && npm test

# 4. It runs on its own.
cd platform/<unit> && npm run dev
```

## Why the platform can rebuild the claw agent from scratch

The original claw agent was a Python service with its own chat API, its own
MCP wiring and its own browser panel. The platform rebuilt the useful part of
it - the part that turns a message into tool calls - as
`platform/clients/claw-agent`:

- it speaks **standard MCP over HTTP** to the edge gateway, so it needs no
  knowledge of the Stockroom server's internals;
- it gets its tools from `tools/list`, so a new tool appears without a code
  change;
- it reaches the tools through the gateway, so the token stays server-side and
  the audit trail is the same as for any other client;
- it holds no state, so it scales like the rest of the platform.

Nothing of the original claw code is needed, and nothing of it is imported:
the unit is a new implementation of the same behaviour over the same
standards.
