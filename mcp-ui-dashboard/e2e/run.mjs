import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { applyMigrations, startDevServer } from "./harness.mjs";
import { run } from "./e2e.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, "..");
const repo = resolve(here, "..", "..");
const port = Number(process.env.E2E_PORT ?? 8830);
const upstreamPort = Number(process.env.E2E_UPSTREAM_PORT ?? 8821);
const gitCommonDir = execFileSync(
  "git",
  ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  { cwd: repo, encoding: "utf8" },
).trim();
const mainRepo = dirname(gitCommonDir);
const upstreamCwd = resolve(mainRepo, "step-21-capstone-mcp-app");

await applyMigrations(upstreamCwd);

const upstream = await startDevServer({
  port: upstreamPort,
  cwd: upstreamCwd,
  extraArgs: [
    "--var",
    "DEV_TOKEN:test-token",
    "--var",
    `AUTH_AUDIENCE:http://127.0.0.1:${upstreamPort}/mcp`,
    "--var",
    "INTERNAL_TOKEN:internal-test-token",
    "--var",
    "CHECKOUT_BASE_URL:https://checkout.stripe.test",
  ],
});

let server;
try {
  server = await startDevServer({
    port,
    cwd,
    extraArgs: [
      "--var",
      `MCP_UPSTREAM_URL:http://127.0.0.1:${upstreamPort}/mcp`,
      "--var",
      "MCP_UPSTREAM_TOKEN:test-token",
    ],
  });

  const ok = await run(server.baseUrl);
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  if (server) console.error(server.output().slice(-4000));
  console.error(upstream.output().slice(-4000));
  process.exitCode = 1;
} finally {
  if (server) await server.stop();
  await upstream.stop();
}
