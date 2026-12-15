export interface Env {
  ASSETS?: Fetcher;
  UPSTREAM_URL?: string;
  OAUTH_ISSUER?: string;
  OAUTH_AUDIENCE?: string;
  OAUTH_JWKS_URL?: string;
  OAUTH_INTROSPECTION_URL?: string;
  ALLOWED_ORIGINS?: string;
  RATE_LIMIT_KV?: KVNamespace;
  RATE_LIMIT_PER_MINUTE?: string;
  SERVICE_TOKEN?: string;
  STOCKROOM?: Fetcher;
  AUTH?: Fetcher;
}

export interface TokenClaims {
  iss: string;
  sub: string;
  aud: string;
  scope: string;
  client_id: string;
  exp: number;
}

export interface Identity {
  subject: string;
  clientId: string;
  scopes: string[];
  claims: TokenClaims;
}

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<Response>;

function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function decodeClaims(token: string): TokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(parts[1])),
    ) as TokenClaims;
    return payload;
  } catch {
    return null;
  }
}

export async function verifyWithJwks(
  token: string,
  jwks: { keys: Array<Record<string, unknown>> },
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== "RS256") return false;
  const jwk = jwks.keys.find((key) => key.kid === header.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk as unknown as JsonWebKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = base64UrlDecode(parts[2]);
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  return crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    signature,
    data,
  );
}

/**
 * A deployed gateway reaches the auth server through a service binding. A
 * worker cannot fetch a workers.dev address from inside a worker, so the
 * binding is the way to make the call. Local development points at a local
 * auth server, so it keeps using the plain fetch.
 */
export function usesServiceBinding(url: string): boolean {
  return /^https:\/\/[^/]*\.workers\.dev(?:\/|$)/i.test(url);
}

export async function fetchAuth(
  env: Env,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
  fetchImpl: FetchLike,
): Promise<Response> {
  if (env.AUTH && usesServiceBinding(url)) {
    return env.AUTH.fetch(new Request(url, init));
  }
  return fetchImpl(url, init);
}

export async function jwksFor(
  env: Env,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<{ keys: Array<Record<string, unknown>> }> {
  const issuer = (env.OAUTH_ISSUER ?? "").replace(/\/$/, "");
  const url = env.OAUTH_JWKS_URL ?? `${issuer}/jwks`;
  const response = await fetchAuth(env, url, { method: "GET" }, fetchImpl);
  if (!response.ok) throw new Error(`The JWKS endpoint answered ${response.status}.`);
  return (await response.json()) as { keys: Array<Record<string, unknown>> };
}

export async function introspect(
  env: Env,
  token: string,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<Record<string, unknown> | null> {
  const issuer = (env.OAUTH_ISSUER ?? "").replace(/\/$/, "");
  const url = env.OAUTH_INTROSPECTION_URL ?? `${issuer}/introspect`;
  const response = await fetchAuth(
    env,
    url,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    },
    fetchImpl,
  );
  if (!response.ok) return null;
  const body = (await response.json()) as Record<string, unknown>;
  return body.active === true ? body : null;
}

export async function authenticate(
  request: Request,
  env: Env,
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<Identity | null> {
  const header = request.headers.get("authorization");
  const token = header?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  if (env.SERVICE_TOKEN && token === env.SERVICE_TOKEN) {
    return {
      subject: "service:gateway",
      clientId: "gateway",
      scopes: ["mcp:tools", "mcp:ui"],
      claims: {
        iss: "service",
        sub: "service:gateway",
        aud: env.OAUTH_AUDIENCE ?? "",
        scope: "mcp:tools mcp:ui",
        client_id: "gateway",
        exp: Math.floor(Date.now() / 1000) + 60,
      },
    };
  }

  const claims = decodeClaims(token);
  if (!claims) return null;
  if (typeof claims.exp !== "number" || claims.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  if (env.OAUTH_ISSUER && claims.iss !== env.OAUTH_ISSUER.replace(/\/$/, "")) {
    return null;
  }
  if (env.OAUTH_AUDIENCE && claims.aud !== env.OAUTH_AUDIENCE) {
    return null;
  }
  if (env.OAUTH_ISSUER) {
    const verified = await (async () => {
      try {
        return await verifyWithJwks(token, await jwksFor(env, fetchImpl), fetchImpl);
      } catch {
        return false;
      }
    })();
    if (!verified) {
      const active = await introspect(env, token, fetchImpl).catch(() => null);
      if (!active) return null;
    }
  }
  return {
    subject: claims.sub,
    clientId: claims.client_id,
    scopes: claims.scope.split(/\s+/).filter(Boolean),
    claims,
  };
}
