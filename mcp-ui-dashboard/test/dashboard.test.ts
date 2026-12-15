import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import {
  buildRequest,
  McpClient,
  readJsonRpc,
  routeQuestion,
  schemaFields,
  toolResultToText,
  widgetName,
  widgetUri,
} from "../public/app.js";
import {
  aggregateDashboard,
  createGateway,
  forwardRpc,
  requestHeaders,
  upstreamConfig,
  widgetHtml,
  type Env,
  type FetchLike,
} from "../src/index.js";

const BASE = "https://dashboard.test";
const ORIGIN = "https://stockroom.example";
const UPSTREAM = `${ORIGIN}/mcp`;

const env = {
  ASSETS: { fetch: async () => new Response("asset", { status: 200 }) },
  MCP_UPSTREAM_URL: UPSTREAM,
  MCP_UPSTREAM_TOKEN: "service-token",
} as unknown as Env;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fakeUpstream(handler: (body: Record<string, any>) => unknown): FetchLike {
  return async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, any>;
    return jsonResponse({ jsonrpc: "2.0", id: 1, result: handler(body) });
  };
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

  it("answers a health check", async () => {
    const response = await SELF.fetch(`${BASE}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, service: "mcp-ui-dashboard" });
  });

  it("publishes the upstream configuration", async () => {
    const response = await SELF.fetch(`${BASE}/api/config`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { upstream: string };
    expect(body.upstream).toContain("/mcp");
  });
});

describe("mcp ui dashboard gateway", () => {
  it("forwards a JSON-RPC call to the upstream server", async () => {
    const seen: Array<{ url: string; init: any }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      seen.push({ url, init });
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: { tools: [{ name: "whoami" }] } });
    };

    const request = new Request(`${BASE}/api/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list",
      },
      body: JSON.stringify(buildRequest("tools/list")),
    });
    const response = await forwardRpc(request, env, fetchImpl);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result: { tools: Array<{ name: string }> } };
    expect(body.result.tools[0].name).toBe("whoami");
    expect(seen[0].url).toBe(UPSTREAM);
    expect(seen[0].init.headers["mcp-method"]).toBe("tools/list");
    expect(seen[0].init.headers.authorization).toBe("Bearer service-token");
  });

  it("prefers the token of the browser over the service token", () => {
    const request = new Request(`${BASE}/api/mcp`, {
      method: "POST",
      headers: { authorization: "Bearer user-token" },
    });
    const headers = requestHeaders(request, upstreamConfig(env));
    expect(headers.authorization).toBe("Bearer user-token");
  });

  it("returns the upstream error status", async () => {
    const fetchImpl: FetchLike = async () => new Response("unauthorized", { status: 401 });
    const request = new Request(`${BASE}/api/mcp`, { method: "POST", body: "{}" });
    const response = await forwardRpc(request, env, fetchImpl);
    expect(response.status).toBe(401);
  });

  it("serves a widget resource as HTML", async () => {
    const fetchImpl = fakeUpstream((body) => {
      if (body.method === "resources/read") {
        return {
          contents: [
            {
              uri: body.params.uri,
              mimeType: "text/html;profile=mcp-app",
              text: "<!doctype html><html><body><h1>Stockroom kpi</h1></body></html>",
            },
          ],
        };
      }
      return {};
    });
    const html = await widgetHtml(env, "kpi", fetchImpl);
    expect(html).toContain("Stockroom kpi");
  });

  it("answers null for an unknown widget", async () => {
    const fetchImpl: FetchLike = async () =>
      jsonResponse({ jsonrpc: "2.0", id: 1, error: { code: -32002, message: "not found" } });
    expect(await widgetHtml(env, "nope", fetchImpl)).toBeNull();
  });

  it("aggregates the dashboard in one call", async () => {
    const fetchImpl = fakeUpstream((body) => ({
      content: [{ type: "text", text: `${body.params.name} ok` }],
      structuredContent: { tool: body.params.name },
    }));
    const aggregate = (await aggregateDashboard(env, fetchImpl)) as Record<
      string,
      { tool?: string }
    >;
    expect(aggregate.summary?.tool).toBe("get_sales_summary");
    expect(aggregate.orders?.tool).toBe("list_orders");
    expect(aggregate.events?.tool).toBe("list_recent_events");
    expect(aggregate.plan?.tool).toBe("get_plan_usage");
  });

  it("routes the API through the gateway", async () => {
    const gateway = createGateway(env, fakeUpstream((body) => ({ method: body.method })));
    const response = await gateway.fetch(
      new Request(`${BASE}/api/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", "mcp-method": "tools/list" },
        body: JSON.stringify(buildRequest("tools/list")),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result: { method: string } };
    expect(body.result.method).toBe("tools/list");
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
    const response = new Response(
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { ok: true } }),
      { headers: { "content-type": "application/json" } },
    );
    expect((await readJsonRpc(response)).result).toEqual({ ok: true });
  });

  it("parses the last JSON-RPC frame of an SSE response", async () => {
    const body = [
      'data: {"jsonrpc":"2.0","id":1,"result":{"first":true}}',
      'data: {"jsonrpc":"2.0","id":1,"result":{"last":true}}',
    ].join("\n\n");
    const response = new Response(body, { headers: { "content-type": "text/event-stream" } });
    expect((await readJsonRpc(response)).result).toEqual({ last: true });
  });

  it("calls a server through the client", async () => {
    const fetchImpl = fakeUpstream(() => ({ tools: [{ name: "whoami" }] }));
    const client = new McpClient({ url: UPSTREAM, fetchImpl: fetchImpl as never });
    const tools = await client.listTools();
    expect((tools.tools ?? []).length).toBe(1);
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
    expect(widgetName("ui://stockroom/kpi.html")).toBe("kpi");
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

  it("routes a question to the tool that answers it", () => {
    const tools = [
      { name: "get_sales_summary" },
      { name: "list_orders" },
      { name: "list_recent_events" },
      { name: "whoami" },
    ];
    expect(routeQuestion("what are the sales numbers?", tools)?.name).toBe("get_sales_summary");
    expect(routeQuestion("show me the orders", tools)?.name).toBe("list_orders");
    expect(routeQuestion("any events today?", tools)?.name).toBe("list_recent_events");
    expect(routeQuestion("who am i?", tools)?.name).toBe("whoami");
    expect(routeQuestion("something else", tools)).toBeNull();
  });
});

describe("dashboard cors", () => {
  it("answers a preflight for an allowed origin", async () => {
    const gateway = createGateway({
      ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
      ALLOWED_ORIGINS: "https://mcp-ui-dashboard.pages.dev",
    });
    const response = await gateway.fetch(
      new Request("https://dashboard.test/api/mcp", {
        method: "OPTIONS",
        headers: {
          origin: "https://mcp-ui-dashboard.pages.dev",
          "access-control-request-method": "POST",
        },
      }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://mcp-ui-dashboard.pages.dev",
    );
  });

  it("refuses an unknown origin", async () => {
    const gateway = createGateway({
      ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
      ALLOWED_ORIGINS: "https://mcp-ui-dashboard.pages.dev",
    });
    const response = await gateway.fetch(
      new Request("https://dashboard.test/api/config", {
        headers: { origin: "https://evil.test" },
      }),
    );
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("adds the allow-origin header to an api response", async () => {
    const gateway = createGateway({
      ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
      ALLOWED_ORIGINS: "https://mcp-ui-dashboard.pages.dev",
    });
    const response = await gateway.fetch(
      new Request("https://dashboard.test/api/config", {
        headers: { origin: "https://mcp-ui-dashboard.pages.dev" },
      }),
    );
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://mcp-ui-dashboard.pages.dev",
    );
    const body = (await response.json()) as { allowedOrigins: string[] };
    expect(body.allowedOrigins).toContain("https://mcp-ui-dashboard.pages.dev");
  });
});
