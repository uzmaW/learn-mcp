import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { buildRequest, McpClient, readJsonRpc, schemaFields, toolResultToText, widgetUri } from "../public/app.js";

const BASE = "https://dashboard.test";

async function rpc(method: string, params: Record<string, unknown> = {}) {
  const response = await SELF.fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(typeof params.name === "string" ? { "mcp-name": params.name } : {}),
      ...(typeof params.uri === "string" ? { "mcp-name": params.uri } : {}),
    },
    body: JSON.stringify(buildRequest(method, params)),
  });
  return { status: response.status, body: await readJsonRpc(response) };
}

describe("mcp ui dashboard worker", () => {
  it("serves the dashboard shell", async () => {
    const response = await SELF.fetch(`${BASE}/`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("MCP UI Dashboard");
    expect(html).toContain('id="server-url"');
    expect(html).toContain('src="/app.js"');
  });

  it("serves the client script and the stylesheet", async () => {
    const script = await SELF.fetch(`${BASE}/app.js`);
    expect(script.status).toBe(200);
    expect(await script.text()).toContain("class McpClient");

    const styles = await SELF.fetch(`${BASE}/styles.css`);
    expect(styles.status).toBe(200);
    expect(await styles.text()).toContain("--accent");
  });

  it("serves the widget documents", async () => {
    const widget = await SELF.fetch(`${BASE}/widgets/kpi.html`);
    expect(widget.status).toBe(200);
    const html = await widget.text();
    expect(html).toContain("<html");
    expect(html).toContain("mcp:tool-result");
  });

  it("answers a health check", async () => {
    const response = await SELF.fetch(`${BASE}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, server: "mcp-ui-dashboard" });
  });

  it("exposes the demo tools over MCP", async () => {
    const { body } = await rpc("tools/list");
    const tools = (body.result?.tools ?? []) as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toContain("dashboard_summary");
    expect(tools.map((tool) => tool.name)).toContain("ask");
  });

  it("returns widget metadata with a tool result", async () => {
    const { body } = await rpc("tools/call", {
      name: "dashboard_summary",
      arguments: {},
    });
    const result = body.result ?? {};
    expect(result.structuredContent?.kpis?.revenueCents).toBeGreaterThan(0);
    expect(result._meta?.["ui/resourceUri"]).toBe("ui://stockroom/kpi.html");
  });

  it("publishes the widget resources", async () => {
    const { body } = await rpc("resources/list");
    const resources = (body.result?.resources ?? []) as Array<{ uri: string }>;
    expect(resources.map((resource) => resource.uri)).toContain("ui://stockroom/kpi.html");
  });
});

describe("mcp ui dashboard client", () => {
  it("builds a protocol request with the metadata the server expects", () => {
    const request = buildRequest("tools/list");
    expect(request.jsonrpc).toBe("2.0");
    expect(request.method).toBe("tools/list");
    expect(request.params._meta["io.modelcontextprotocol/protocolVersion"]).toBe(
      "2026-07-28",
    );
  });

  it("parses a JSON response", async () => {
    const response = new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { ok: true } }), {
      headers: { "content-type": "application/json" },
    });
    expect((await readJsonRpc(response)).result).toEqual({ ok: true });
  });

  it("parses the last JSON-RPC frame of an SSE response", async () => {
    const body = ["data: {\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"first\":true}}", "data: {\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"last\":true}}"].join("\n\n");
    const response = new Response(body, {
      headers: { "content-type": "text/event-stream" },
    });
    expect((await readJsonRpc(response)).result).toEqual({ last: true });
  });

  it("calls a server through the client", async () => {
    const client = new McpClient({
      url: `${BASE}/mcp`,
      fetchImpl: (input, init) => SELF.fetch(String(input), init as RequestInit),
    });
    const tools = await client.listTools();
    expect((tools.tools ?? []).length).toBeGreaterThan(0);
  });

  it("extracts the text and the widget from a tool result", () => {
    const result = {
      content: [{ type: "text", text: "hello" }],
      structuredContent: { value: 1 },
      _meta: { "ui/resourceUri": "ui://stockroom/kpi.html" },
    };
    expect(toolResultToText(result).text).toBe("hello");
    expect(toolResultToText(result).isError).toBe(false);
    expect(widgetUri(result)).toBe("ui://stockroom/kpi.html");
  });

  it("falls back to the structured content when there is no text", () => {
    const parsed = toolResultToText({ structuredContent: { text: "structured" } });
    expect(parsed.text).toBe("structured");
  });

  it("lists the fields of a tool schema", () => {
    const fields = schemaFields({
      type: "object",
      properties: { year: { type: "integer", description: "Year" }, note: { type: "string" } },
      required: ["year"],
    });
    expect(fields).toEqual([
      { name: "year", type: "integer", description: "Year", required: true },
      { name: "note", type: "string", description: "", required: false },
    ]);
  });
});
