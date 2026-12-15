import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const configPath = resolve(here, "../public/config.js");
const endpoint =
  process.env.MCP_DASHBOARD_ENDPOINT ??
  "https://learn-mcp-ui-dashboard.meenathemes.workers.dev/api/mcp";

writeFileSync(
  configPath,
  [
    "// Written by scripts/write-pages-config.mjs before a Pages deployment.",
    "window.MCP_DASHBOARD_CONFIG = {",
    `  endpoint: ${JSON.stringify(endpoint)},`,
    "};",
    "",
  ].join("\n"),
  "utf8",
);

console.log(`The Pages shell will call ${endpoint}`);
