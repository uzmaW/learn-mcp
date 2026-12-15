import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { createGateway, upstreamHeaders } from "../src/index";
import { corsConfig, isAllowedOrigin, withCors } from "../src/cors";
import { decodeClaims } from "../src/oauth";
import { createMemoryRateLimiter } from "../src/ratelimit";
import type { Env, FetchLike } from "../src/oauth";

const ORIGIN = "http://127.0.0.1:8830";
const UPSTREAM = "http://127.0.0.1:8821/mcp";
const ISSUER = "http://127.0.0.1:8840";

const env = {
  UPSTREAM_URL: UPSTREAM,
  OAUTH_ISSUER: ISSUER,
  OAUTH_AUDIENCE: ISSUER,
  ALLOWED_ORIGINS: ORIGIN,
  RATE_LIMIT_PER_MINUTE: "2",
} as unknown as Env;

function unsignedToken(overrides: Record<string, unknown> = {}): string {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  const header = encode({ alg: "none", typ: "JWT" });
  const payload = encode({
    iss: ISSUER,
    sub: "user-1",
    aud: ISSUER,
    scope: "mcp:tools mcp:ui",
    client_id: "stockroom-cli",
    exp: Math.floor(Date.now() / 1000) + 600,
    ...overrides,
  });
  return `${header}.${payload}.signature`;
}

describe("edge gateway cors", () => {
  it("allows a configured origin", () => {
    const config = corsConfig(ORIGIN);
    expect(isAllowedOrigin(ORIGIN, config)).toBe(true);
    expect(isAllowedOrigin("http://evil.test", config)).toBe(false);
  });

  it("answers a preflight for an allowed origin", async () => {
    const response = await SELF.fetch(`${ISSUER.replace(ISSUER, "http://127.0.0.1:8850")}/mcp`, {
      method: "OPTIONS",
      headers: {
        origin: ORIGIN,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type,mcp-method",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(response.headers.get("access-control-allow-headers")).toContain("mcp-method");
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("refuses a preflight from an unknown origin", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8850/mcp", {
      method: "OPTIONS",
      headers: { origin: "http://evil.test" },
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("adds the CORS headers to a normal response", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8850/health", {
      headers: { origin: ORIGIN },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  it("keeps the response headers when the CORS headers are added", () => {
    const config = corsConfig(ORIGIN);
    const request = new Request("http://127.0.0.1:8850/health", { headers: { origin: ORIGIN } });
    const response = withCors(
      new Response("ok", { headers: { "x-test": "1" } }),
      request,
      config,
    );
    expect(response.headers.get("x-test")).toBe("1");
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe("edge gateway authorization", () => {
  it("refuses a request without a token", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8850/mcp", { method: "POST" });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("resource_metadata");
  });

  it("refuses an expired token", async () => {
    const token = unsignedToken({ exp: Math.floor(Date.now() / 1000) - 10 });
    const response = await SELF.fetch("http://127.0.0.1:8850/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("refuses a token with the wrong audience", async () => {
    const token = unsignedToken({ aud: "http://other.test" });
    const response = await SELF.fetch("http://127.0.0.1:8850/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("refuses a token without the mcp:tools scope", async () => {
    const token = unsignedToken({ scope: "mcp:ui" });
    const gateway = createGateway(
      { ...env, OAUTH_ISSUER: undefined, OAUTH_AUDIENCE: undefined },
      { fetchImpl: async () => new Response("{}", { status: 200 }) },
    );
    const response = await gateway.fetch(
      new Request("http://127.0.0.1:8850/mcp", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("forbidden");
  });
});

describe("edge gateway routing", () => {
  it("forwards an MCP call to the upstream and keeps the MCP headers", async () => {
    const seen: Array<{ url: string; init: any }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }), {
        headers: { "content-type": "application/json" },
      });
    };
    const gateway = createGateway(
      { ...env, OAUTH_ISSUER: undefined, OAUTH_AUDIENCE: undefined, SERVICE_TOKEN: "service-token" },
      { fetchImpl },
    );
    const response = await gateway.fetch(
      new Request("http://127.0.0.1:8850/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer service-token",
          "mcp-method": "tools/list",
          "mcp-protocol-version": "2026-07-28",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(seen[0].url).toBe(UPSTREAM);
    expect(seen[0].init.headers["mcp-method"]).toBe("tools/list");
    expect(seen[0].init.headers["mcp-protocol-version"]).toBe("2026-07-28");
    expect(response.headers.get("x-request-id")).toBeTruthy();
  });

  it("answers 404 for an unknown route", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8850/nope");
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("not_found");
  });

  it("publishes the gateway configuration", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8850/api/config");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { upstream: string; allowedOrigins: string[] };
    expect(body.upstream).toBe(UPSTREAM);
    expect(body.allowedOrigins).toContain(ORIGIN);
  });

  it("forwards the authenticated subject to the upstream", () => {
    const headers = upstreamHeaders(
      new Request("http://127.0.0.1:8850/mcp", {
        headers: { authorization: "Bearer token", "mcp-name": "whoami" },
      }),
      "user-1",
    );
    expect(headers["x-authenticated-subject"]).toBe("user-1");
    expect(headers["mcp-name"]).toBe("whoami");
    expect(headers.authorization).toBe("Bearer token");
  });
});

describe("edge gateway helpers", () => {
  it("decodes the claims of a token", () => {
    const claims = decodeClaims(unsignedToken());
    expect(claims?.sub).toBe("user-1");
    expect(claims?.scope).toContain("mcp:tools");
  });

  it("counts the requests in a fixed window", async () => {
    const limiter = createMemoryRateLimiter(2);
    expect((await limiter.hit("client")).allowed).toBe(true);
    expect((await limiter.hit("client")).allowed).toBe(true);
    const third = await limiter.hit("client");
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect((await limiter.hit("other-client")).allowed).toBe(true);
  });
});

describe("edge gateway session delegation", () => {
  it("accepts a Stockroom session token and keeps the caller's company", async () => {
    const gateway = createGateway(
      {
        ...env,
        OAUTH_ISSUER: undefined,
        OAUTH_AUDIENCE: undefined,
      } as unknown as Env,
      {
        fetchImpl: async (url) => {
          if (url.endsWith("/api/auth/me")) {
            return Response.json({
              userId: "usr-amara-osei",
              companyId: "northwind-labs",
              role: "owner",
              scopes: ["mcp:tools"],
            });
          }
          return Response.json({ ok: true });
        },
      },
    );
    const response = await gateway.fetch(
      new Request("http://127.0.0.1:8850/mcp", {
        method: "POST",
        headers: { authorization: "Bearer stockroom-session-token" },
      }),
    );
    expect(response.status).toBe(200);
  });

  it("refuses a token the Stockroom does not know", async () => {
    const gateway = createGateway(
      {
        ...env,
        OAUTH_ISSUER: undefined,
        OAUTH_AUDIENCE: undefined,
      } as unknown as Env,
      {
        fetchImpl: async () => new Response("{}", { status: 401 }),
      },
    );
    const response = await gateway.fetch(
      new Request("http://127.0.0.1:8850/mcp", {
        method: "POST",
        headers: { authorization: "Bearer unknown-session-token" },
      }),
    );
    expect(response.status).toBe(401);
  });

  it("refuses the request when the Stockroom cannot be reached", async () => {
    const gateway = createGateway(
      {
        ...env,
        OAUTH_ISSUER: undefined,
        OAUTH_AUDIENCE: undefined,
      } as unknown as Env,
      {
        fetchImpl: async () => {
          throw new Error("the identity service is down");
        },
      },
    );
    const response = await gateway.fetch(
      new Request("http://127.0.0.1:8850/mcp", {
        method: "POST",
        headers: { authorization: "Bearer stockroom-session-token" },
      }),
    );
    expect(response.status).toBe(401);
  });
});
