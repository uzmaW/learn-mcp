import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assert, assertEqual, createReporter, rpc } from "./harness.mjs";

const platformRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function run({ gateway, stockroom, dashboard, token }) {
  const reporter = createReporter();

  await reporter.checkAsync("the authorization server issues a service token", async () => {
    assert(token.length > 20, "the token should be a JWT");
    assert(token.split(".").length === 3, "the token should have three JWT parts");
  });

  await reporter.checkAsync("the gateway lists the Stockroom tools", async () => {
    const { status, body } = await rpc(`${gateway}/mcp`, "tools/list", {}, { token });
    assertEqual(status, 200, "status");
    assert(!body.error, `tools/list failed: ${JSON.stringify(body.error)}`);
    const names = (body.result?.tools ?? []).map((tool) => tool.name);
    for (const expected of ["get_sales_summary", "list_orders", "whoami"]) {
      assert(names.includes(expected), `tools/list should include ${expected}`);
    }
  });

  await reporter.checkAsync("the gateway calls a Stockroom tool", async () => {
    const { status, body } = await rpc(
      `${gateway}/mcp`,
      "tools/call",
      { name: "get_sales_summary", arguments: {} },
      { token },
    );
    assertEqual(status, 200, "status");
    assert(!body.error, `tools/call failed: ${JSON.stringify(body.error)}`);
    assert(
      String(body.result?.content?.[0]?.text ?? "").length > 0,
      "the tool should return content",
    );
  });

  await reporter.checkAsync("the gateway refuses a request without a token", async () => {
    const response = await fetch(`${gateway}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", "mcp-method": "tools/list" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assertEqual(response.status, 401, "status");
    assert(
      (response.headers.get("www-authenticate") ?? "").includes("resource_metadata"),
      "the challenge should point at the resource metadata",
    );
  });

  await reporter.checkAsync("the gateway answers a CORS preflight for an allowed origin", async () => {
    const response = await fetch(`${gateway}/mcp`, {
      method: "OPTIONS",
      headers: {
        origin: "http://127.0.0.1:8830",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type,mcp-method,mcp-name",
      },
    });
    assertEqual(response.status, 204, "status");
    assertEqual(
      response.headers.get("access-control-allow-origin"),
      "http://127.0.0.1:8830",
      "allow-origin",
    );
    assert(
      (response.headers.get("access-control-allow-headers") ?? "").includes("mcp-name"),
      "the MCP headers should be allowed",
    );
  });

  await reporter.checkAsync("the gateway refuses a CORS preflight from an unknown origin", async () => {
    const response = await fetch(`${gateway}/mcp`, {
      method: "OPTIONS",
      headers: { origin: "http://evil.test" },
    });
    assertEqual(response.status, 403, "status");
    assertEqual(response.headers.get("access-control-allow-origin"), null, "allow-origin");
  });

  await reporter.checkAsync("the Stockroom server accepts the OAuth token directly", async () => {
    const { status, body } = await rpc(
      `${stockroom}/mcp`,
      "tools/list",
      {},
      { token, origin: "http://127.0.0.1:8830" },
    );
    assertEqual(status, 200, "status");
    assert(!body.error, `tools/list failed: ${JSON.stringify(body.error)}`);
  });

  await reporter.checkAsync("the gateway accepts a Stockroom session token", async () => {
    const email = `e2e-${Date.now()}@platform.test`;
    const signUp = await fetch(`${stockroom}/api/auth/sign-up`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "platform-e2e-2026", name: "E2E User" }),
    });
    assertEqual(signUp.status, 201, "sign-up status");
    const session = await signUp.json();
    const companyId = session.company?.id ?? session.companyId;
    const { status, body } = await rpc(
      `${gateway}/mcp`,
      "tools/call",
      { name: "whoami", arguments: {} },
      { token: session.token },
    );
    assertEqual(status, 200, "status");
    assert(!body.error, `tools/call failed: ${JSON.stringify(body.error)}`);
    const text = String(body.result?.content?.[0]?.text ?? "");
    assert(
      text.includes(companyId),
      `whoami should name the company ${companyId}: ${text}`,
    );
  });

  await reporter.checkAsync("the Stockroom server refuses a request without a token", async () => {
    const response = await fetch(`${stockroom}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", "mcp-method": "tools/list" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assertEqual(response.status, 401, "status");
  });

  await reporter.checkAsync("the dashboard reaches the gateway and the Stockroom server", async () => {
    const response = await fetch(`${dashboard}/api/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-method": "tools/list",
        "mcp-protocol-version": "2026-07-28",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "platform-e2e", version: "0.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    });
    const text = await response.text();
    assertEqual(response.status, 200, `status (body: ${text.slice(0, 300)})`);
    const body = JSON.parse(text);
    const names = (body.result?.tools ?? []).map((tool) => tool.name);
    assert(names.includes("get_sales_summary"), "the dashboard should list the Stockroom tools");
  });

  await reporter.checkAsync("the claw client lists the tools through the gateway", async () => {
    const result = spawnSync(
      "node",
      ["--experimental-strip-types", "src/cli.ts", "--url", `${gateway}/mcp`],
      {
        cwd: resolve(platformRoot, "clients/claw-client"),
        encoding: "utf8",
        env: { ...process.env, MCP_TOKEN: token },
      },
    );
    assertEqual(result.status, 0, `the client failed: ${result.stderr}`);
    const body = JSON.parse(result.stdout);
    assert(
      body.tools.includes("get_sales_summary"),
      `the client should list the Stockroom tools: ${result.stdout}`,
    );
  });

  await reporter.checkAsync("the claw client calls a tool through the gateway", async () => {
    const result = spawnSync(
      "node",
      [
        "--experimental-strip-types",
        "src/cli.ts",
        "--url",
        `${gateway}/mcp`,
        "--tool",
        "get_sales_summary",
        "--args",
        "{}",
      ],
      {
        cwd: resolve(platformRoot, "clients/claw-client"),
        encoding: "utf8",
        env: { ...process.env, MCP_TOKEN: token },
      },
    );
    assertEqual(result.status, 0, `the client failed: ${result.stderr}`);
    const body = JSON.parse(result.stdout);
    assert(
      String(body.content?.[0]?.text ?? "").length > 0,
      "the tool should return content",
    );
  });

  await reporter.checkAsync("the dashboard resolves a widget through the gateway", async () => {
    const response = await fetch(`${dashboard}/api/widgets/kpi.html`);
    assertEqual(response.status, 200, "status");
    assert((await response.text()).length > 0, "the widget document should not be empty");
  });

  return reporter.finish();
}
