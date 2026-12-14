import {
  assert,
  assertEqual,
  callTool,
  createReporter,
  listTools,
  rpc,
} from "./harness.mjs";

export async function run(baseUrl) {
  const reporter = createReporter();

  await reporter.checkAsync("the dashboard shell is served", async () => {
    const response = await fetch(`${baseUrl}/`);
    assertEqual(response.status, 200, "status");
    const html = await response.text();
    assert(html.includes("MCP UI Dashboard"), "the shell should carry the dashboard title");
    assert(html.includes('id="server-url"'), "the shell should carry the server field");
    assert(html.includes("get_sales_summary"), "the shell should offer the real Stockroom tools");
  });

  await reporter.checkAsync("the browser client is served", async () => {
    const response = await fetch(`${baseUrl}/app.js`);
    assertEqual(response.status, 200, "status");
    const script = await response.text();
    assert(script.includes("class McpClient"), "the client should ship the MCP client");
    assert(script.includes("mcp-protocol-version"), "the client should send the protocol version");
    assert(script.includes("/api/mcp"), "the client should default to the gateway");
  });

  await reporter.checkAsync("the health endpoint answers", async () => {
    const response = await fetch(`${baseUrl}/health`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assertEqual(body.service, "mcp-ui-dashboard", "service");
  });

  await reporter.checkAsync("the configuration names the upstream server", async () => {
    const response = await fetch(`${baseUrl}/api/config`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(body.upstream.includes("/mcp"), "the upstream should be an MCP endpoint");
  });

  await reporter.checkAsync("the gateway lists the real Stockroom tools", async () => {
    const tools = await listTools(baseUrl);
    for (const expected of ["get_sales_summary", "list_orders", "list_recent_events", "whoami"]) {
      assert(tools.includes(expected), `tools/list should include ${expected}`);
    }
  });

  await reporter.checkAsync("the gateway calls a real Stockroom tool", async () => {
    const result = await callTool(baseUrl, "get_sales_summary", {});
    assert(result.isError === undefined, "get_sales_summary should not error");
    assert(
      String(result.content?.[0]?.text ?? "").length > 0,
      "the summary should come back with content",
    );
  });

  await reporter.checkAsync("the gateway resolves a widget resource", async () => {
    const response = await fetch(`${baseUrl}/api/widgets/kpi.html`);
    assertEqual(response.status, 200, "status");
    const html = await response.text();
    assert(html.length > 0, "the widget document should not be empty");
  });

  await reporter.checkAsync("the gateway answers 404 for an unknown widget", async () => {
    const response = await fetch(`${baseUrl}/api/widgets/does-not-exist.html`);
    assertEqual(response.status, 404, "status");
  });

  await reporter.checkAsync("the gateway aggregates the dashboard", async () => {
    const response = await fetch(`${baseUrl}/api/dashboard`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assert(body.upstream, "the aggregate should name the upstream");
    for (const key of ["summary", "orders", "events", "plan"]) {
      assert(key in body, `the aggregate should carry ${key}`);
    }
  });

  await reporter.checkAsync("the upstream Stockroom server publishes its widgets", async () => {
    const { body } = await rpc(baseUrl, "resources/list", {});
    if (body.error) throw new Error(`resources/list failed: ${JSON.stringify(body.error)}`);
    const resources = body.result?.resources ?? [];
    assert(
      resources.some((resource) => String(resource.uri) === "ui://stockroom/kpi.html"),
      "the widget resources should be listed",
    );
  });

  return reporter.finish();
}
