import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { applyMigrations, ensureInstalled, startDevServer } from "./harness.mjs";
import { run } from "./checks.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const platformRoot = resolve(here, "..");
const repoRoot = resolve(platformRoot, "..");

const authPort = Number(process.env.E2E_AUTH_PORT ?? 8840);
const stockroomPort = Number(process.env.E2E_STOCKROOM_PORT ?? 8821);
const gatewayPort = Number(process.env.E2E_GATEWAY_PORT ?? 8850);
const dashboardPort = Number(process.env.E2E_DASHBOARD_PORT ?? 8830);

const issuer = `http://127.0.0.1:${authPort}`;

for (const unit of [
  resolve(platformRoot, "services/auth-server"),
  resolve(platformRoot, "services/edge-gateway"),
  resolve(platformRoot, "services/stockroom-mcp"),
  resolve(repoRoot, "mcp-ui-dashboard"),
]) {
  ensureInstalled(unit);
}

applyMigrations(resolve(platformRoot, "services/auth-server"));
applyMigrations(resolve(platformRoot, "services/stockroom-mcp"));

const auth = await startDevServer({
  port: authPort,
  cwd: resolve(platformRoot, "services/auth-server"),
  extraArgs: ["--var", `ISSUER:${issuer}`],
});

let stockroom;
let gateway;
let dashboard;
try {
  stockroom = await startDevServer({
    port: stockroomPort,
    cwd: resolve(platformRoot, "services/stockroom-mcp"),
    healthPath: "/",
    extraArgs: [
      "--var",
      `OAUTH_ISSUER:${issuer}`,
      "--var",
      `OAUTH_AUDIENCE:${issuer}`,
      "--var",
      `AUTH_AUDIENCE:${issuer}`,
      "--var",
      "ALLOWED_ORIGINS:http://127.0.0.1:8830",
      "--var",
      "DEV_TOKEN:test-token",
      "--var",
      "INTERNAL_TOKEN:internal-test-token",
      "--var",
      "CHECKOUT_BASE_URL:https://checkout.stripe.test",
    ],
  });

  gateway = await startDevServer({
    port: gatewayPort,
    cwd: resolve(platformRoot, "services/edge-gateway"),
    extraArgs: [
      "--var",
      `UPSTREAM_URL:http://127.0.0.1:${stockroomPort}/mcp`,
      "--var",
      `OAUTH_ISSUER:${issuer}`,
      "--var",
      `OAUTH_AUDIENCE:${issuer}`,
      "--var",
      "ALLOWED_ORIGINS:http://127.0.0.1:8830",
    ],
  });

  const tokenResponse = await fetch(`${issuer}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: "stockroom-cli",
      client_secret: "stockroom-secret",
    }).toString(),
  });
  const { access_token: token } = await tokenResponse.json();

  dashboard = await startDevServer({
    port: dashboardPort,
    cwd: resolve(repoRoot, "mcp-ui-dashboard"),
    extraArgs: [
      "--var",
      `MCP_UPSTREAM_URL:http://127.0.0.1:${gatewayPort}/mcp`,
      "--var",
      `MCP_UPSTREAM_TOKEN:${token}`,
    ],
  });

  const ok = await run({
    gateway: gateway.baseUrl,
    stockroom: stockroom.baseUrl,
    dashboard: dashboard.baseUrl,
    token,
  });
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  for (const server of [dashboard, gateway, stockroom, auth]) {
    if (server) console.error(server.output().slice(-3000));
  }
  process.exitCode = 1;
} finally {
  if (dashboard) await dashboard.stop();
  if (gateway) await gateway.stop();
  if (stockroom) await stockroom.stop();
  await auth.stop();
}
