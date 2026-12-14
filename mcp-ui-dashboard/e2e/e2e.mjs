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
  });

  await reporter.checkAsync("the browser client is served", async () => {
    const response = await fetch(`${baseUrl}/app.js`);
    assertEqual(response.status, 200, "status");
    const script = await response.text();
    assert(script.includes("class McpClient"), "the client should ship the MCP client");
    assert(script.includes("mcp-protocol-version"), "the client should send the protocol version");
  });

  await reporter.checkAsync("the widget documents are served", async () => {
    for (const name of ["kpi", "table", "chart"]) {
      const response = await fetch(`${baseUrl}/widgets/${name}.html`);
      assertEqual(response.status, 200, `${name} status`);
      const html = await response.text();
      assert(html.includes("mcp:tool-result"), `${name} should listen for tool results`);
    }
  });

  await reporter.checkAsync("the health endpoint answers", async () => {
    const response = await fetch(`${baseUrl}/health`);
    assertEqual(response.status, 200, "status");
    const body = await response.json();
    assertEqual(body.server, "mcp-ui-dashboard", "server");
  });

  await reporter.checkAsync("the demo MCP server lists its tools", async () => {
    const tools = await listTools(baseUrl);
    for (const expected of ["dashboard_summary", "dashboard_orders", "dashboard_events", "ask", "whoami"]) {
      assert(tools.includes(expected), `tools/list should include ${expected}`);
    }
  });

  await reporter.checkAsync("a tool call returns widget metadata", async () => {
    const result = await callTool(baseUrl, "dashboard_summary", {});
    assert(result.structuredContent?.kpis?.revenueCents > 0, "the summary should carry numbers");
    assertEqual(
      result._meta?.["ui/resourceUri"],
      "ui://stockroom/kpi.html",
      "widget uri",
    );
  });

  await reporter.checkAsync("the chat tool answers a question", async () => {
    const result = await callTool(baseUrl, "ask", { message: "how many orders are there?" });
    assert(result.isError === undefined, "ask should not error");
    assert(
      String(result.content?.[0]?.text ?? "").includes("demo orders"),
      "the answer should mention the demo orders",
    );
  });

  await reporter.checkAsync("the widget resources are published", async () => {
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
