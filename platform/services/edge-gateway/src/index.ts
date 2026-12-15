import {
  CORS_HEADERS,
  ERROR_CODES,
  MCP_HEADERS,
} from "./contracts";
import { corsConfig, preflightResponse, withCors } from "./cors";
import { authenticate, type Env, type FetchLike, usesServiceBinding } from "./oauth";
import {
  createKvRateLimiter,
  createMemoryRateLimiter,
  rateLimitPerMinute,
} from "./ratelimit";

export interface GatewayOptions {
  fetchImpl?: FetchLike;
  now?: () => number;
}

function jsonError(code: string, message: string, status: number): Response {
  return Response.json({ error: code, message }, { status });
}

export function requestId(request: Request): string {
  return request.headers.get(MCP_HEADERS.requestId) ?? crypto.randomUUID();
}

export function upstreamHeaders(request: Request, identitySubject: string): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": request.headers.get("content-type") ?? "application/json",
    accept: request.headers.get("accept") ?? "application/json, text/event-stream",
  };
  for (const header of [
    MCP_HEADERS.protocolVersion,
    MCP_HEADERS.method,
    MCP_HEADERS.name,
    MCP_HEADERS.sessionId,
  ]) {
    const value = request.headers.get(header);
    if (value) headers[header] = value;
  }
  const authorization = request.headers.get("authorization");
  if (authorization) headers.authorization = authorization;
  headers["x-authenticated-subject"] = identitySubject;
  return headers;
}

export function createGateway(env: Env, options: GatewayOptions = {}) {
  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);
  const config = corsConfig(env.ALLOWED_ORIGINS);
  const limit = rateLimitPerMinute(env);
  const limiter = env.RATE_LIMIT_KV
    ? createKvRateLimiter(env.RATE_LIMIT_KV, limit)
    : createMemoryRateLimiter(limit);

  return {
    async fetch(request: Request): Promise<Response> {
      const id = requestId(request);
      const url = new URL(request.url);
      const origin = request.headers.get("origin");

      if (request.method === "OPTIONS") {
        return withCors(preflightResponse(request, config), request, config);
      }

      if (url.pathname === "/health") {
        return withCors(
          Response.json({ ok: true, service: "edge-gateway", requestId: id }),
          request,
          config,
        );
      }

      if (url.pathname === "/api/config" && request.method === "GET") {
        return withCors(
          Response.json({
            upstream: env.UPSTREAM_URL ?? null,
            issuer: env.OAUTH_ISSUER ?? null,
            allowedOrigins: config.allowedOrigins,
            rateLimitPerMinute: limit,
            requestId: id,
          }),
          request,
          config,
        );
      }

      const isMcp = url.pathname === "/mcp" || url.pathname === "/api/mcp";
      if (!isMcp) {
        return withCors(
          jsonError(ERROR_CODES.notFound, "Unknown gateway route.", 404),
          request,
          config,
        );
      }

      const identity = await authenticate(request, env, fetchImpl);
      if (!identity) {
        const challenge = [
          `Bearer realm="stockroom"`,
          `resource_metadata="${(env.OAUTH_ISSUER ?? "").replace(/\/$/, "")}/.well-known/oauth-protected-resource"`,
        ].join(", ");
        const response = jsonError(
          ERROR_CODES.unauthorized,
          "A valid bearer token is required.",
          401,
        );
        response.headers.set("www-authenticate", challenge);
        return withCors(response, request, config);
      }

      if (!identity.scopes.includes("mcp:tools")) {
        return withCors(
          jsonError(ERROR_CODES.forbidden, "The token is missing the mcp:tools scope.", 403),
          request,
          config,
        );
      }

      const rate = await limiter.hit(identity.clientId || identity.subject);
      if (!rate.allowed) {
        const response = jsonError(
          ERROR_CODES.rateLimited,
          `The rate limit of ${rate.limit} requests per minute is exhausted.`,
          429,
        );
        response.headers.set("retry-after", "60");
        return withCors(response, request, config);
      }

      const upstreamUrl = env.UPSTREAM_URL;
      if (!upstreamUrl) {
        return withCors(
          jsonError(ERROR_CODES.upstream, "The gateway has no upstream configured.", 503),
          request,
          config,
        );
      }

      const body = request.method === "GET" ? undefined : await request.text();
      const upstreamRequestHeaders = upstreamHeaders(request, identity.subject);
      const upstream = env.STOCKROOM && usesServiceBinding(upstreamUrl)
        ? await env.STOCKROOM.fetch(
            new Request(upstreamUrl, {
              method: request.method,
              headers: upstreamRequestHeaders,
              body,
            }),
          )
        : await fetchImpl(upstreamUrl, {
            method: request.method,
            headers: upstreamRequestHeaders,
            body,
          });

      const headers = new Headers(upstream.headers);
      headers.set(MCP_HEADERS.requestId, id);
      headers.set(
        CORS_HEADERS.vary,
        headers.get(CORS_HEADERS.vary)
          ? `${headers.get(CORS_HEADERS.vary)}, Origin`
          : "Origin",
      );
      const response = new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      });
      return withCors(response, request, config);
    },
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const id = requestId(request);
    const started = Date.now();
    const response = await createGateway(env).fetch(request);
    console.log(
      JSON.stringify({
        event: "gateway.request",
        requestId: id,
        method: request.method,
        path: new URL(request.url).pathname,
        status: response.status,
        durationMs: Date.now() - started,
        origin: request.headers.get("origin") ?? null,
      }),
    );
    return response;
  },
};
