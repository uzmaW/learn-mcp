import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { applyMigrations, startDevServer } from "./harness.mjs";
import { run } from "./e2e.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, "..");
const port = Number(process.env.E2E_PORT ?? 8819);

await applyMigrations(cwd);

const server = await startDevServer({
  port,
  cwd,
  extraArgs: [
    "--var",
    "DEV_TOKEN:test-token",
    "--var",
    "AUTH_AUDIENCE:http://127.0.0.1:" + port + "/mcp",
    "--var",
    "INTERNAL_TOKEN:internal-test-token",
    "--var",
    "CHECKOUT_BASE_URL:https://checkout.stripe.test",
  ],
});

try {
  const ok = await run(server.baseUrl);
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  console.error(server.output().slice(-4000));
  process.exitCode = 1;
} finally {
  await server.stop();
}
