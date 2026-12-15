import { corsConfig, preflightResponse, withCors } from "./cors";

export interface Env {
  ASSETS: Fetcher;
  MCP_UPSTREAM_URL?: string;
  MCP_UPSTREAM_TOKEN?: string;
  MCP_UPSTREAM_AUDIENCE?: string;
  MCP_CACHE_TTL?: string;
  ALLOWED_ORIGINS?: string;
  MCP_GATEWAY?: Fetcher;
}

export interface GatewayConfig {
  url: string;
  token: string;
  audience: string;
  cacheTtl: number;
}

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<Response>;

export function upstreamConfig(env: Env): GatewayConfig {
  return {
    url: env.MCP_UPSTREAM_URL ?? "https://stockroom-edge-gateway.meenathemes.workers.dev/mcp",
    token: env.MCP_UPSTREAM_TOKEN ?? "",
    audience: env.MCP_UPSTREAM_AUDIENCE ?? "",
    cacheTtl: Number(env.MCP_CACHE_TTL ?? 30),
  };
}

/**
 * A deployed dashboard calls the gateway through a service binding. A worker
 * cannot fetch a workers.dev address from inside a worker, so the binding is
 * the way to make the call. Local development points at a local worker, so it
 * keeps using the plain fetch.
 */
export function usesServiceBinding(url: string): boolean {
  return /^https:\/\/[^/]*\.workers\.dev(?:\/|$)/i.test(url);
}

export function upstreamFetch(
  env: Env,
  fetchImpl: FetchLike,
): FetchLike {
  if (!env.MCP_GATEWAY) return fetchImpl;
  if (!usesServiceBinding(upstreamConfig(env).url)) return fetchImpl;
  return (input, init) => env.MCP_GATEWAY?.fetch(input, init) as Promise<Response>;
}

export function requestHeaders(
  request: Request,
  config: GatewayConfig,
): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": request.headers.get("mcp-protocol-version") ?? "2026-07-28",
  };
  const method = request.headers.get("mcp-method");
  if (method) headers["mcp-method"] = method;
  const name = request.headers.get("mcp-name");
  if (name) headers["mcp-name"] = name;
  const forwarded = request.headers.get("authorization");
  const token = forwarded?.replace(/^Bearer\s+/i, "") || config.token;
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

export async function forwardRpc(
  request: Request,
  env: Env,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<Response> {
  const config = upstreamConfig(env);
  if (!config.url) {
    return Response.json(
      { error: "no_upstream", message: "MCP_UPSTREAM_URL is not set." },
      { status: 503 },
    );
  }
  const body = await request.text();
  const upstream = await upstreamFetch(env, fetchImpl)(config.url, {
    method: "POST",
    headers: requestHeaders(request, config),
    body,
  });
  const payload = await upstream.text();
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  headers.set("cache-control", "no-store");
  return new Response(payload, { status: upstream.status, headers });
}

export async function rpcCall(
  env: Env,
  config: GatewayConfig,
  method: string,
  params: Record<string, unknown>,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<Record<string, unknown>> {
  const response = await upstreamFetch(env, fetchImpl)(config.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(typeof params.name === "string" ? { "mcp-name": params.name } : {}),
      ...(typeof params.uri === "string" ? { "mcp-name": params.uri } : {}),
      ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "mcp-ui-dashboard", version: "0.1.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  const raw = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  const frames = contentType.includes("text/event-stream")
    ? raw
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trim())
        .filter(Boolean)
    : [raw];
  for (const frame of frames.reverse()) {
    try {
      const parsed = JSON.parse(frame) as Record<string, unknown>;
      if ("result" in parsed) return (parsed.result ?? {}) as Record<string, unknown>;
      if ("error" in parsed) {
        throw new Error(
          String((parsed.error as { message?: string })?.message ?? "MCP error"),
        );
      }
    } catch (error) {
      if (error instanceof SyntaxError) continue;
      throw error;
    }
  }
  throw new Error(`No JSON-RPC result from ${method} (HTTP ${response.status})`);
}

export async function aggregateDashboard(
  env: Env,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<unknown> {
  const config = upstreamConfig(env);
  const empty: Record<string, unknown> = {};
  const [summary, orders, events, plan] = await Promise.all([
    rpcCall(env, config, "tools/call", { name: "get_sales_summary", arguments: {} }, fetchImpl).catch(
      () => empty,
    ),
    rpcCall(env, config, "tools/call", { name: "list_orders", arguments: { limit: 10 } }, fetchImpl).catch(
      () => empty,
    ),
    rpcCall(env, config, "tools/call", { name: "list_recent_events", arguments: {} }, fetchImpl).catch(
      () => empty,
    ),
    rpcCall(env, config, "tools/call", { name: "get_plan_usage", arguments: {} }, fetchImpl).catch(
      () => empty,
    ),
  ]);
  return {
    summary: summary.structuredContent ?? summary,
    orders: orders.structuredContent ?? orders,
    events: events.structuredContent ?? events,
    plan: plan.structuredContent ?? plan,
    upstream: config.url,
  };
}

export async function widgetHtml(
  env: Env,
  name: string,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<string | null> {
  const config = upstreamConfig(env);
  const uri = `ui://stockroom/${name}.html`;
  try {
    const result = await rpcCall(env, config, "resources/read", { uri }, fetchImpl);
    const contents = (result.contents ?? []) as Array<{ text?: string; blob?: string }>;
    return contents[0]?.text ?? null;
  } catch {
    return null;
  }
}

export function createGateway(env: Env, fetchImpl: FetchLike = fetch as FetchLike) {
  const cors = corsConfig(env.ALLOWED_ORIGINS);

  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      const isApi = url.pathname.startsWith("/api/");

      if (request.method === "OPTIONS" && isApi) {
        return withCors(preflightResponse(request, cors), request, cors);
      }

      if (url.pathname === "/api/mcp") {
        return withCors(await forwardRpc(request, env, fetchImpl), request, cors);
      }

      if (url.pathname === "/api/dashboard" && request.method === "GET") {
        try {
          return withCors(
            Response.json(await aggregateDashboard(env, fetchImpl)),
            request,
            cors,
          );
        } catch (error) {
          return withCors(
            Response.json(
              {
                error: "upstream_error",
                message: error instanceof Error ? error.message : String(error),
              },
              { status: 502 },
            ),
            request,
            cors,
          );
        }
      }

      if (url.pathname.startsWith("/api/widgets/") && request.method === "GET") {
        const name = url.pathname.slice("/api/widgets/".length).replace(/\.html$/, "");
        const html = await widgetHtml(env, name, fetchImpl);
        if (!html) {
          return withCors(
            Response.json({ error: "not_found", widget: name }, { status: 404 }),
            request,
            cors,
          );
        }
        return withCors(
          new Response(html, {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "content-security-policy": "frame-ancestors 'self'",
            },
          }),
          request,
          cors,
        );
      }

      if (url.pathname === "/api/config" && request.method === "GET") {
        const config = upstreamConfig(env);
        return withCors(
          Response.json({
            upstream: config.url,
            audience: config.audience,
            cacheTtl: config.cacheTtl,
            allowedOrigins: cors.allowedOrigins,
          }),
          request,
          cors,
        );
      }

      if (url.pathname === "/health") {
        return Response.json({ ok: true, service: "mcp-ui-dashboard" });
      }

      return env.ASSETS.fetch(request);
    },
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return createGateway(env).fetch(request);
  },
};
