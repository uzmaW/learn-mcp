export interface ClawClientOptions {
  url: string;
  token?: string;
  clientName?: string;
  fetchImpl?: typeof fetch;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

export const PROTOCOL_VERSION = "2026-07-28";

export async function fetchClientCredentialsToken(input: {
  issuer: string;
  clientId: string;
  clientSecret: string;
  scope?: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const issuer = input.issuer.replace(/\/$/, "");
  const response = await fetchImpl(`${issuer}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: input.clientId,
      client_secret: input.clientSecret,
      ...(input.scope ? { scope: input.scope } : {}),
    }).toString(),
  });
  if (!response.ok) {
    throw new Error(`The token endpoint answered ${response.status}.`);
  }
  const body = (await response.json()) as { access_token?: string };
  if (!body.access_token) throw new Error("The token endpoint returned no access token.");
  return body.access_token;
}

export class ClawMcpClient {
  private readonly url: string;
  private readonly token?: string;
  private readonly clientName: string;
  private readonly fetchImpl: typeof fetch;
  private requestId = 0;

  constructor(options: ClawClientOptions) {
    this.url = options.url;
    this.token = options.token;
    this.clientName = options.clientName ?? "claw-client";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    this.requestId += 1;
    const id = this.requestId;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": method,
    };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (typeof params.name === "string") headers["mcp-name"] = params.name;
    if (typeof params.uri === "string") headers["mcp-name"] = params.uri;

    const response = await this.fetchImpl(this.url, {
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
              name: this.clientName,
              version: "0.1.0",
            },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    });

    const body = await readJsonRpc(response);
    if (body.error) {
      throw new Error(`${body.error.message} (code ${body.error.code})`);
    }
    return body.result ?? {};
  }

  async listTools(): Promise<Array<{ name: string; description?: string }>> {
    const result = await this.request("tools/list");
    return (result.tools ?? []) as Array<{ name: string; description?: string }>;
  }

  async callTool(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    return this.request("tools/call", { name, arguments: args });
  }
}

export async function readJsonRpc(response: Response): Promise<JsonRpcResponse> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const frames = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter(Boolean);
    for (const frame of frames.reverse()) {
      try {
        const parsed = JSON.parse(frame) as JsonRpcResponse;
        if (parsed.result || parsed.error) return parsed;
      } catch {
        // Not a JSON-RPC frame, keep looking.
      }
    }
    throw new Error(`No JSON-RPC frame in the SSE response: ${text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(text) as JsonRpcResponse;
  } catch {
    throw new Error(`The response was not JSON (${response.status}): ${text.slice(0, 200)}`);
  }
}
