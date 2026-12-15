export interface Env {
  DB: D1Database;
  ISSUER: string;
  TOKEN_TTL_SECONDS?: string;
  CLIENT_SECRET?: string;
}

export interface ClientRow {
  client_id: string;
  client_secret_hash: string;
  redirect_uris: string;
  scope: string;
  grant_types: string;
}

interface CodeRow {
  code: string;
  client_id: string;
  user_id: string;
  redirect_uri: string;
  code_challenge: string;
  scope: string;
  expires_at: number;
}

interface RefreshRow {
  refresh_token: string;
  client_id: string;
  user_id: string;
  scope: string;
  expires_at: number;
}

interface JwkRow {
  kid: string;
  private_jwk: string;
  public_jwk: string;
}

export interface TokenClaims {
  iss: string;
  sub: string;
  aud: string;
  scope: string;
  client_id: string;
  iat: number;
  exp: number;
  jti: string;
}

const encoder = new TextEncoder();

export function base64UrlEncode(value: string | ArrayBuffer | Uint8Array): string {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function decodeJsonSegment(segment: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(base64UrlDecode(segment))) as Record<
    string,
    unknown
  >;
}

export function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyPkce(
  challenge: string,
  verifier: string,
  method: string,
): Promise<boolean> {
  if (method === "plain") return challenge === verifier;
  if (method !== "S256") return false;
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return base64UrlEncode(digest) === challenge;
}

export function parseBasicAuthorization(header: string | null): {
  clientId: string;
  clientSecret: string;
} | null {
  if (!header?.startsWith("Basic ")) return null;
  try {
    const decoded = atob(header.slice("Basic ".length));
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;
    return {
      clientId: decodeURIComponent(decoded.slice(0, separator)),
      clientSecret: decodeURIComponent(decoded.slice(separator + 1)),
    };
  } catch {
    return null;
  }
}

export async function loadSigningKey(env: Env): Promise<{ kid: string; key: CryptoKey }> {
  const existing = await env.DB.prepare("SELECT kid, private_jwk FROM jwk LIMIT 1").first<{
    kid: string;
    private_jwk: string;
  }>();
  if (existing) {
    const jwk = JSON.parse(existing.private_jwk) as JsonWebKey;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
    return { kid: existing.kid, key };
  }
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const kid = `stockroom-${Date.now().toString(36)}`;
  await env.DB.prepare(
    "INSERT INTO jwk (kid, private_jwk, public_jwk) VALUES (?, ?, ?)",
  )
    .bind(kid, JSON.stringify(privateJwk), JSON.stringify(publicJwk))
    .run();
  return { kid, key: pair.privateKey };
}

export async function signAccessToken(
  env: Env,
  claims: Omit<TokenClaims, "iss" | "iat" | "exp" | "jti">,
  ttlSeconds: number,
): Promise<string> {
  const { kid, key } = await loadSigningKey(env);
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenClaims = {
    ...claims,
    iss: env.ISSUER,
    iat: now,
    exp: now + ttlSeconds,
    jti: crypto.randomUUID(),
  };
  const header = { alg: "RS256", typ: "JWT", kid };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
    JSON.stringify(payload),
  )}`;
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    encoder.encode(signingInput),
  );
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function tokenTtl(env: Env): number {
  const configured = Number(env.TOKEN_TTL_SECONDS ?? 3600);
  return Number.isFinite(configured) && configured > 0 ? configured : 3600;
}

export async function findClient(env: Env, clientId: string): Promise<ClientRow | null> {
  return env.DB.prepare("SELECT * FROM clients WHERE client_id = ?").bind(clientId).first<ClientRow>();
}

export async function authenticateClient(
  env: Env,
  request: Request,
  form: URLSearchParams,
): Promise<ClientRow | null> {
  const basic = parseBasicAuthorization(request.headers.get("authorization"));
  const clientId = basic?.clientId ?? form.get("client_id") ?? "";
  const clientSecret = basic?.clientSecret ?? form.get("client_secret") ?? "";
  const client = await findClient(env, clientId);
  if (!client) return null;
  const actual = await sha256Hex(clientSecret);
  if (!constantTimeEqual(actual, client.client_secret_hash)) return null;
  return client;
}

export function scopeFor(
  client: Pick<ClientRow, "scope">,
  requested: string | null,
): string {
  const allowed = client.scope.split(/\s+/).filter(Boolean);
  const asked = (requested ?? "").split(/\s+/).filter(Boolean);
  const granted = asked.filter((scope) => allowed.includes(scope));
  return granted.length > 0 ? granted.join(" ") : allowed.join(" ");
}

export async function issueAuthorizationCode(
  env: Env,
  input: {
    clientId: string;
    userId: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string;
  },
): Promise<string> {
  const code = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare(
    "INSERT INTO authorization_codes (code, client_id, user_id, redirect_uri, code_challenge, scope, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      code,
      input.clientId,
      input.userId,
      input.redirectUri,
      input.codeChallenge,
      input.scope,
      Date.now() + 5 * 60 * 1000,
    )
    .run();
  return code;
}

export async function consumeAuthorizationCode(
  env: Env,
  code: string,
  clientId: string,
): Promise<CodeRow | null> {
  const row = await env.DB.prepare("SELECT * FROM authorization_codes WHERE code = ?").bind(code).first<CodeRow>();
  if (!row || row.client_id !== clientId || row.expires_at < Date.now()) return null;
  await env.DB.prepare("DELETE FROM authorization_codes WHERE code = ?").bind(code).run();
  return row;
}

export async function storeRefreshToken(
  env: Env,
  input: { clientId: string; userId: string; scope: string },
): Promise<string> {
  const token = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare(
    "INSERT INTO refresh_tokens (refresh_token, client_id, user_id, scope, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(token, input.clientId, input.userId, input.scope, Date.now() + 30 * 24 * 60 * 60 * 1000)
    .run();
  return token;
}

export async function consumeRefreshToken(
  env: Env,
  token: string,
  clientId: string,
): Promise<RefreshRow | null> {
  const row = await env.DB.prepare("SELECT * FROM refresh_tokens WHERE refresh_token = ?")
    .bind(token)
    .first<RefreshRow>();
  if (!row || row.client_id !== clientId || row.expires_at < Date.now()) return null;
  await env.DB.prepare("DELETE FROM refresh_tokens WHERE refresh_token = ?").bind(token).run();
  return row;
}

export async function publicJwks(env: Env): Promise<Record<string, unknown>> {
  await loadSigningKey(env);
  const row = await env.DB.prepare("SELECT kid, public_jwk FROM jwk LIMIT 1").first<{
    kid: string;
    public_jwk: string;
  }>();
  if (!row) return { keys: [] };
  const jwk = JSON.parse(row.public_jwk) as JsonWebKey;
  return { keys: [{ ...jwk, kid: row.kid, alg: "RS256", use: "sig" }] };
}

export function metadata(env: Env): Record<string, unknown> {
  const issuer = env.ISSUER.replace(/\/$/, "");
  return {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    introspection_endpoint: `${issuer}/introspect`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "client_credentials", "refresh_token"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["mcp:tools", "mcp:ui"],
  };
}
