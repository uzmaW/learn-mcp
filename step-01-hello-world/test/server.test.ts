import { describe, expect, it } from "vitest";

import worker from "../src/index";

const PROTOCOL_VERSION = "2026-07-28";

interface RpcResult {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: { greeting?: string; timezone?: string; time?: string };
  isError?: boolean;
  resultType?: string;
  tools?: Array<{ name: string; description?: string }>;
}

interface RpcResponse {
  jsonrpc?: string;
  id?: number;
  result?: RpcResult;
  error?: { code: number; message: string };
}

function rpc(
  id: number,
  method: string,
  params: Record<string, unknown>,
  name?: string,
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": PROTOCOL_VERSION,
    "Mcp-Method": method,
    // The Workers test runtime does not add a Host header to a directly
    // constructed Request; real clients always send one.
    Host: "localhost",
  };

  if (name !== undefined) {
    headers["Mcp-Name"] = name;
  }

  return worker.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
            "io.modelcontextprotocol/clientInfo": {
              name: "vitest",
              version: "0.0.0",
            },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  );
}

function callTool(
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<Response> {
  return rpc(id, "tools/call", { name, arguments: args }, name);
}

async function readResponse(response: Response): Promise<RpcResponse> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("text/event-stream")) {
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);

    return JSON.parse(data[data.length - 1] ?? "{}") as RpcResponse;
  }

  return JSON.parse(text) as RpcResponse;
}

describe("learn-mcp-step-01", () => {
  it("lists greet and get_time", async () => {
    const response = await rpc(1, "tools/list", {});
    expect(response.status).toBe(200);

    const body = await readResponse(response);
    expect(body.error).toBeUndefined();
    expect(body.result?.tools?.map((tool) => tool.name).sort()).toEqual([
      "get_time",
      "greet",
    ]);
  });

  it("greets the requested person", async () => {
    const response = await callTool(2, "greet", { name: "Ada" });
    expect(response.status).toBe(200);

    const body = await readResponse(response);
    expect(body.error).toBeUndefined();
    expect(body.result?.content?.[0]?.text).toContain("Ada");
    expect(body.result?.structuredContent?.greeting).toContain("Ada");
  });

  it("returns a time for a valid zone and an error for an invalid zone", async () => {
    const ok = await readResponse(
      await callTool(3, "get_time", { timezone: "Europe/London" }),
    );
    expect(ok.result?.isError).toBeUndefined();
    expect(ok.result?.content?.[0]?.text).toContain("Europe/London");

    const bad = await readResponse(
      await callTool(4, "get_time", { timezone: "Mars/Olympus" }),
    );
    expect(bad.result?.isError).toBe(true);
    expect(bad.result?.content?.[0]?.text).toContain("Unknown time zone");
  });

  it("keeps no state between 20 concurrent calls", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `Person ${index}`);
    const responses = await Promise.all(
      names.map((name, index) => callTool(100 + index, "greet", { name })),
    );
    const bodies = await Promise.all(responses.map(readResponse));
    const byId = new Map(bodies.map((body) => [body.id, body]));

    for (const [index, name] of names.entries()) {
      const body = byId.get(100 + index);
      expect(body?.error).toBeUndefined();
      expect(body?.result?.content?.[0]?.text).toContain(name);
      expect(body?.result?.structuredContent?.greeting).toContain(name);
    }
  });
});
