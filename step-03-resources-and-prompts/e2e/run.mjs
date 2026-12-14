import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { startDevServer } from "./harness.mjs";
import { run } from "./e2e.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, "..");
const port = Number(process.env.E2E_PORT ?? 8803);

const server = await startDevServer({ port, cwd });

try {
  const ok = await run(server.baseUrl);
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  console.error(server.output().slice(-3000));
  process.exitCode = 1;
} finally {
  await server.stop();
}
