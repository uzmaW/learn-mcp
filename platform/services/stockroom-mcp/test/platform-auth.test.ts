import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { decodeClaims, identityFromToken, type FetchLike } from "../src/oauth";

const ISSUER = "http://127.0.0.1:8840";
const ALLOWED_ORIGIN = "http://127.0.0.1:8830";

function base64Url(value: string | ArrayBuffer | Uint8Array): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signingKey() {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { pair, publicJwk };
}

async function issueToken(
  key: CryptoKey,
  kid: string,
  claims: Record<string, unknown>,
): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const payload = base64Url(JSON.stringify(claims));
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(signature)}`;
}

describe("stockroom cors", () => {
  it("answers a preflight for an allowed origin", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8821/mcp", {
      method: "OPTIONS",
      headers: {
        origin: ALLOWED_ORIGIN,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type,mcp-method,mcp-name",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get("access-control-allow-headers")).toContain("mcp-name");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("refuses a preflight from an unknown origin", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8821/mcp", {
      method: "OPTIONS",
      headers: { origin: "http://evil.test" },
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("adds the CORS headers to the service response", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8821/", {
      headers: { origin: ALLOWED_ORIGIN },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);
  });
});

describe("stockroom oauth", () => {
  it("maps a verified token to an identity", async () => {
    const { pair, publicJwk } = await signingKey();
    const kid = "test-key";
    const token = await issueToken(pair.privateKey, kid, {
      iss: ISSUER,
      sub: "user-42",
      aud: ISSUER,
      scope: "mcp:tools mcp:ui",
      client_id: "stockroom-cli",
      tenant: "acme",
      role: "admin",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256" }] }), {
        headers: { "content-type": "application/json" },
      });

    const identity = await identityFromToken(
      { OAUTH_ISSUER: ISSUER, OAUTH_AUDIENCE: ISSUER },
      token,
      fetchImpl,
    );
    expect(identity?.userId).toBe("user-42");
    expect(identity?.companyId).toBe("acme");
    expect(identity?.role).toBe("admin");
    expect(identity?.clientId).toBe("stockroom-cli");
    expect(identity?.scopes).toContain("mcp:tools");
  });

  it("refuses a token with the wrong audience", async () => {
    const { pair, publicJwk } = await signingKey();
    const kid = "test-key";
    const token = await issueToken(pair.privateKey, kid, {
      iss: ISSUER,
      sub: "user-42",
      aud: "http://other.test",
      scope: "mcp:tools",
      client_id: "stockroom-cli",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256" }] }), {
        headers: { "content-type": "application/json" },
      });
    const identity = await identityFromToken(
      { OAUTH_ISSUER: ISSUER, OAUTH_AUDIENCE: ISSUER },
      token,
      fetchImpl,
    );
    expect(identity).toBeNull();
  });

  it("refuses a token without the mcp:tools scope", async () => {
    const { pair, publicJwk } = await signingKey();
    const kid = "test-key";
    const token = await issueToken(pair.privateKey, kid, {
      iss: ISSUER,
      sub: "user-42",
      aud: ISSUER,
      scope: "mcp:ui",
      client_id: "stockroom-cli",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256" }] }), {
        headers: { "content-type": "application/json" },
      });
    const identity = await identityFromToken({ OAUTH_ISSUER: ISSUER }, token, fetchImpl);
    expect(identity).toBeNull();
  });

  it("refuses an expired token", async () => {
    const { pair, publicJwk } = await signingKey();
    const kid = "test-key";
    const token = await issueToken(pair.privateKey, kid, {
      iss: ISSUER,
      sub: "user-42",
      aud: ISSUER,
      scope: "mcp:tools",
      client_id: "stockroom-cli",
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256" }] }), {
        headers: { "content-type": "application/json" },
      });
    expect(await identityFromToken({ OAUTH_ISSUER: ISSUER }, token, fetchImpl)).toBeNull();
  });

  it("decodes the claims of a token", async () => {
    const { pair } = await signingKey();
    const token = await issueToken(pair.privateKey, "kid", { sub: "user-1", scope: "mcp:tools" });
    expect(decodeClaims(token)?.sub).toBe("user-1");
  });
});

describe("stockroom service token", () => {
  it("accepts the service token as the service company", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8821/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer service-test-token",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
        "mcp-method": "tools/list",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("get_sales_summary");
  });

  it("refuses an unknown service token", async () => {
    const response = await SELF.fetch("http://127.0.0.1:8821/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer not-the-service-token",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-method": "tools/list",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });
    expect(response.status).toBe(401);
  });
});
