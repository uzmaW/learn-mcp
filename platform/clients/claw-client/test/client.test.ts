import { describe, expect, it } from "vitest";

import { ClawMcpClient, fetchClientCredentialsToken, readJsonRpc } from "../src/index";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("claw client token", () => {
  it("asks the authorization server for a service token", async () => {
    const seen: Array<{ url: string; init: any }> = [];
    const fetchImpl = (async (url: string, init: any) => {
      seen.push({ url, init });
      return jsonResponse({ access_token: "token-1", token_type: "Bearer" });
    }) as typeof fetch;

    const token = await fetchClientCredentialsToken({
      issuer: "http://127.0.0.1:8840/",
      clientId: "stockroom-cli",
      clientSecret: "stockroom-secret",
      fetchImpl,
    });
    expect(token).toBe("token-1");
    expect(seen[0].url).toBe("http://127.0.0.1:8840/token");
    expect(seen[0].init.body).toContain("grant_type=client_credentials");
  });

  it("reports a token endpoint failure", async () => {
    const fetchImpl = (async () => new Response("nope", { status: 401 })) as typeof fetch;
    await expect(
      fetchClientCredentialsToken({
        issuer: "http://127.0.0.1:8840",
        clientId: "stockroom-cli",
        clientSecret: "wrong",
        fetchImpl,
      }),
    ).rejects.toThrow("401");
  });
});

describe("claw client requests", () => {
  it("sends the MCP metadata the server expects", async () => {
    const seen: Array<{ init: any }> = [];
    const fetchImpl = (async (_url: string, init: any) => {
      seen.push({ init });
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: { tools: [{ name: "whoami" }] } });
    }) as typeof fetch;

    const client = new ClawMcpClient({
      url: "http://127.0.0.1:8850/mcp",
      token: "token-1",
      fetchImpl,
    });
    const tools = await client.listTools();
    expect(tools[0].name).toBe("whoami");
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["mcp-method"]).toBe("tools/list");
    expect(headers["mcp-protocol-version"]).toBe("2026-07-28");
    expect(headers.authorization).toBe("Bearer token-1");
    const body = JSON.parse(seen[0].init.body as string);
    expect(body.params._meta["io.modelcontextprotocol/protocolVersion"]).toBe("2026-07-28");
  });

  it("sends the tool name in the mcp-name header", async () => {
    const seen: Array<{ init: any }> = [];
    const fetchImpl = (async (_url: string, init: any) => {
      seen.push({ init });
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: { content: [] } });
    }) as typeof fetch;

    const client = new ClawMcpClient({
      url: "http://127.0.0.1:8850/mcp",
      token: "token-1",
      fetchImpl,
    });
    await client.callTool("get_sales_summary", { year: 2026 });
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["mcp-name"]).toBe("get_sales_summary");
    const body = JSON.parse(seen[0].init.body as string);
    expect(body.params.arguments).toEqual({ year: 2026 });
  });

  it("raises a readable error for a JSON-RPC error", async () => {
    const fetchImpl = (async () =>
      jsonResponse({
        jsonrpc: "2.0",
        id: 1,
        error: { code: -32601, message: "Method not found" },
      })) as typeof fetch;
    const client = new ClawMcpClient({ url: "http://127.0.0.1:8850/mcp", fetchImpl });
    await expect(client.listTools()).rejects.toThrow("Method not found");
  });
});

describe("claw client response parsing", () => {
  it("reads a JSON response", async () => {
    const body = await readJsonRpc(jsonResponse({ jsonrpc: "2.0", id: 1, result: { ok: true } }));
    expect(body.result).toEqual({ ok: true });
  });

  it("reads the last frame of an SSE response", async () => {
    const response = new Response(
      [
        'data: {"jsonrpc":"2.0","id":1,"result":{"first":true}}',
        'data: {"jsonrpc":"2.0","id":1,"result":{"last":true}}',
      ].join("\n\n"),
      { headers: { "content-type": "text/event-stream" } },
    );
    expect((await readJsonRpc(response)).result).toEqual({ last: true });
  });
});
