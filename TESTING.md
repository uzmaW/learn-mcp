# Testing the bootcamp steps

Every step in this repository is a standalone Cloudflare Workers project with three
layers of verification:

| Layer | Where | What it proves |
| --- | --- | --- |
| Unit and integration | `step-XX-*/test/*.test.ts` (`npm test`) | The server logic and the MCP protocol surface behave as the step describes, inside the Workers runtime (`@cloudflare/vitest-pool-workers`). |
| End to end | `step-XX-*/e2e/e2e.mjs` (`npm run test:e2e`) | A real `wrangler dev` server answers real JSON-RPC requests over Streamable HTTP exactly as a client would. |
| Regression | `node scripts/regression.mjs --all` | Every step branch still passes its own unit and e2e suites, and each later step keeps every tool the earlier steps shipped. |

## Running one step

```bash
cd step-01-hello-world
npm install
npm test          # unit and integration, Workers runtime
npm run test:e2e  # boots wrangler dev and drives /mcp over HTTP
```

## Running the whole regression suite

```bash
node scripts/regression.mjs --all           # every registered step branch
node scripts/regression.mjs --all --step=step-07
node scripts/regression.mjs                 # only the branch you are on
```

`--all` checks out each step branch into a temporary git worktree, installs its
dependencies, runs its unit and e2e suites, and removes the worktree again.

## The step registry

`scripts/steps.json` lists every step with its branch, its test commands and the
tools it is expected to expose. The e2e suite of a step asserts that exact tool
list, so a step that drops or renames a tool from an earlier step fails the
regression run.

## Test data and accounts

Steps 04 and later need a signed-in company. Locally the server accepts the
development token `test-token` together with the headers `x-dev-company`,
`x-dev-user` and `x-dev-role`; those headers are ignored unless the request
carries that token. Production uses the OAuth identity service instead, and
every request must carry a bearer token for this exact audience.
