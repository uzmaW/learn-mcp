import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { OAUTH_PATHS } from "../src/contracts";
import { base64UrlEncode, decodeJsonSegment, sha256Hex } from "../src/tokens";

const CLIENT_ID = "stockroom-cli";
const CLIENT_SECRET = "stockroom-secret";
const ISSUER = "http://127.0.0.1:8840";

async function pkcePair() {
  const verifier = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(digest) };
}

async function authorize(params: Record<string, string>) {
  const url = new URL(`${ISSUER}${OAUTH_PATHS.authorize}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await SELF.fetch(url.toString(), { redirect: "manual" });
  return response;
}

describe("auth server metadata", () => {
  it("publishes the authorization server metadata", async () => {
    const response = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.authorizationServerMetadata}`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.issuer).toBe(ISSUER);
    expect(body.token_endpoint).toBe(`${ISSUER}/token`);
    expect(body.code_challenge_methods_supported).toEqual(["S256"]);
  });

  it("publishes the protected resource metadata", async () => {
    const response = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.protectedResourceMetadata}`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.authorization_servers).toEqual([ISSUER]);
  });

  it("publishes a JWKS with a signing key", async () => {
    const response = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.jwks}`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { keys: Array<Record<string, unknown>> };
    expect(body.keys.length).toBe(1);
    expect(body.keys[0].kty).toBe("RSA");
    expect(body.keys[0].alg).toBe("RS256");
  });
});

describe("auth server authorization code flow", () => {
  it("rejects a redirect_uri that is not registered", async () => {
    const { challenge } = await pkcePair();
    const response = await authorize({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "http://evil.test/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("invalid_request");
  });

  it("rejects a missing PKCE challenge", async () => {
    const response = await authorize({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "http://127.0.0.1:8840/callback",
    });
    expect(response.status).toBe(400);
  });

  it("issues a code that the token endpoint exchanges for a token", async () => {
    const { verifier, challenge } = await pkcePair();
    const response = await authorize({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "http://127.0.0.1:8840/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "state-1",
    });
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("state")).toBe("state-1");
    const code = location.searchParams.get("code") ?? "";

    const tokenResponse = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code_verifier: verifier,
        redirect_uri: "http://127.0.0.1:8840/callback",
      }),
    });
    expect(tokenResponse.status).toBe(200);
    const body = (await tokenResponse.json()) as {
      access_token: string;
      token_type: string;
      refresh_token: string;
      scope: string;
    };
    expect(body.token_type).toBe("Bearer");
    expect(body.scope).toContain("mcp:tools");
    expect(body.refresh_token.length).toBeGreaterThan(10);

    const claims = decodeJsonSegment(body.access_token.split(".")[1]);
    expect(claims.iss).toBe(ISSUER);
    expect(claims.scope).toContain("mcp:tools");
    expect(claims.client_id).toBe(CLIENT_ID);
    expect(typeof claims.exp).toBe("number");
  });

  it("refuses a code that is exchanged twice", async () => {
    const { verifier, challenge } = await pkcePair();
    const response = await authorize({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "http://127.0.0.1:8840/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const code = new URL(response.headers.get("location") ?? "").searchParams.get("code") ?? "";
    const exchange = () =>
      SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          code_verifier: verifier,
        }),
      });
    expect((await exchange()).status).toBe(200);
    expect((await exchange()).status).toBe(400);
  });

  it("refuses a wrong PKCE verifier", async () => {
    const { challenge } = await pkcePair();
    const response = await authorize({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "http://127.0.0.1:8840/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const code = new URL(response.headers.get("location") ?? "").searchParams.get("code") ?? "";
    const tokenResponse = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code_verifier: "not-the-verifier",
      }),
    });
    expect(tokenResponse.status).toBe(400);
    const body = (await tokenResponse.json()) as { error: string };
    expect(body.error).toBe("invalid_grant");
  });
});

describe("auth server client credentials and introspection", () => {
  it("issues a service token for the client credentials grant", async () => {
    const response = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { access_token: string };
    const claims = decodeJsonSegment(body.access_token.split(".")[1]);
    expect(claims.sub).toBe(`service:${CLIENT_ID}`);
  });

  it("refuses a wrong client secret", async () => {
    const response = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: CLIENT_ID,
        client_secret: "wrong",
      }),
    });
    expect(response.status).toBe(401);
  });

  it("introspects a token and reports an unknown token as inactive", async () => {
    const tokenResponse = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.token}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    });
    const { access_token } = (await tokenResponse.json()) as { access_token: string };

    const active = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.introspect}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: access_token,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    });
    const activeBody = (await active.json()) as { active: boolean; client_id?: string };
    expect(activeBody.active).toBe(true);
    expect(activeBody.client_id).toBe(CLIENT_ID);

    const unknown = await SELF.fetch(`${ISSUER}${OAUTH_PATHS.introspect}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: "not-a-token",
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    });
    const unknownBody = (await unknown.json()) as { active: boolean };
    expect(unknownBody.active).toBe(false);
  });
});

describe("auth server helpers", () => {
  it("hashes a secret the same way every time", async () => {
    const first = await sha256Hex("stockroom-secret");
    const second = await sha256Hex("stockroom-secret");
    expect(first).toBe(second);
    expect(first).toBe("4bfc30c357dae5519d02e17abdf20bfa56ad4b5021cc0069c0a5a40925a86350");
  });
});
