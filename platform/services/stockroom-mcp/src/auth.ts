import type { AppEnv, Identity, Role } from "./types";
import { identityFromToken } from "./oauth";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function role(value: unknown): Role {
  return value === "owner" || value === "admin" ? value : "member";
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || null;
}

export function devIdentity(request: Request): Identity {
  const userId = request.headers.get("x-dev-user") ?? "dev-user";
  const companyId = request.headers.get("x-dev-company") ?? "dev-company";
  return {
    userId,
    companyId,
    role: role(request.headers.get("x-dev-role") ?? "owner"),
    scopes: ["openid", "profile", "email", "offline_access", "mcp:tools"],
    clientId: "dev-client",
    email: `${userId}@example.test`,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashPassword(password: string, salt?: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const usedSalt = salt ?? crypto.randomUUID();
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(usedSalt),
      iterations: 100_000,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return `pbkdf2$100000$${usedSalt}$${[...new Uint8Array(bits)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [algorithm, iterations, salt, digest] = stored.split("$");
  if (algorithm !== "pbkdf2" || !salt || !digest) return false;
  const candidate = await hashPassword(password, salt);
  const [, candidateIterations, candidateSalt, candidateDigest] = candidate.split("$");
  if (candidateIterations !== iterations || candidateSalt !== salt) return false;
  return constantTimeEqual(candidateDigest, digest);
}

export async function createSession(
  env: AppEnv,
  input: {
    userId: string;
    companyId: string;
    role: Role;
    email: string;
    scopes?: string[];
  },
): Promise<{ token: string; expiresAt: number }> {
  const token = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  await env.DB.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, company_id, role, scopes, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      await sha256Hex(token),
      input.userId,
      input.companyId,
      input.role,
      (input.scopes ?? ["openid", "profile", "email", "mcp:tools"]).join(" "),
      expiresAt,
      new Date().toISOString(),
    )
    .run();
  return { token, expiresAt };
}

async function sessionIdentity(
  env: AppEnv,
  token: string,
): Promise<Identity | null> {
  const row = await env.DB.prepare(
    `SELECT s.user_id, s.company_id, s.role, s.scopes, s.expires_at, u.email
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(await sha256Hex(token))
    .first<{
      user_id: string;
      company_id: string;
      role: string;
      scopes: string;
      expires_at: number;
      email: string;
    }>();
  if (!row) return null;
  if (row.expires_at < Math.floor(Date.now() / 1000)) return null;
  const scopes = row.scopes.split(" ").filter(Boolean);
  if (!scopes.includes("mcp:tools")) return null;
  return {
    userId: row.user_id,
    companyId: row.company_id,
    role: role(row.role),
    scopes,
    clientId: "mcp-client",
    expiresAt: row.expires_at,
    email: row.email,
  };
}

async function remoteIdentity(
  env: AppEnv,
  request: Request,
  token: string,
): Promise<Identity> {
  const target = env.AUTH_IDENTITY_URL;
  if (!target) {
    throw new HttpError(401, "The bearer token is not valid for this server");
  }
  const response = await fetch(target, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
    },
  });
  if (response.status === 401 || response.status === 403) {
    throw new HttpError(401, "The bearer token is not valid for this server");
  }
  if (!response.ok) {
    throw new HttpError(502, "The identity service is unavailable");
  }
  const body = (await response.json()) as Record<string, unknown>;
  if (env.AUTH_AUDIENCE) {
    const audience = String(body.audience ?? body.resource ?? "").replace(/\/$/, "");
    const expected = env.AUTH_AUDIENCE.replace(/\/$/, "");
    if (!audience || audience !== expected) {
      throw new HttpError(401, "The bearer token is for a different resource");
    }
  }
  const userId = String(body.user_id ?? body.sub ?? "");
  const companyId = String(body.tenant ?? body.organization_id ?? "");
  if (!userId || !companyId) {
    throw new HttpError(403, "The token has no active company");
  }
  const rawScopes = body.scopes;
  const scopes = Array.isArray(rawScopes)
    ? rawScopes.map(String)
    : String(rawScopes ?? "").split(" ").filter(Boolean);
  if (!scopes.includes("mcp:tools")) {
    throw new HttpError(403, "The token is missing the mcp:tools scope");
  }
  return {
    userId,
    companyId,
    role: role(body.role),
    scopes,
    clientId: String(body.client_id ?? ""),
    expiresAt: typeof body.expires_at === "number" ? body.expires_at : undefined,
  };
}

/**
 * A service token is a shared secret between our own services, for example
 * the edge gateway or the dashboard. It identifies the service, not a person,
 * so it only carries the tool scope and the service company.
 */
export function serviceIdentity(env: AppEnv): Identity {
  return {
    userId: "service:dashboard",
    companyId: env.INTERNAL_COMPANY_ID ?? "internal-service",
    role: "owner",
    scopes: ["mcp:tools"],
    clientId: "service",
    email: "service@example.test",
  };
}

export async function authenticate(
  request: Request,
  env: AppEnv,
): Promise<Identity> {
  const token = bearerToken(request);
  if (!token) {
    throw new HttpError(401, "A bearer token is required");
  }
  if (env.DEV_TOKEN && constantTimeEqual(token, env.DEV_TOKEN)) {
    return devIdentity(request);
  }
  if (env.SERVICE_TOKEN && constantTimeEqual(token, env.SERVICE_TOKEN)) {
    return serviceIdentity(env);
  }
  if (env.DB) {
    const session = await sessionIdentity(env, token).catch(() => null);
    if (session) return session;
  }
  if (env.OAUTH_ISSUER) {
    const identity = await identityFromToken(env, token);
    if (!identity) {
      throw new HttpError(401, "The bearer token is not valid for this server");
    }
    return {
      userId: identity.userId,
      companyId: identity.companyId,
      role: role(identity.role),
      scopes: identity.scopes,
      clientId: identity.clientId,
      expiresAt: identity.expiresAt,
    };
  }
  if (env.AUTH_IDENTITY_URL || env.AUTH) {
    return remoteIdentity(env, request, token);
  }
  throw new HttpError(401, "The bearer token is not valid for this server");
}

export async function authenticatePrincipal(
  request: Request,
  env: AppEnv,
): Promise<Identity> {
  const identity = await authenticate(request, env);
  const member = await ensureCompanyMembership(env, identity);
  return { ...identity, role: member };
}

export async function ensureCompanyMembership(
  env: AppEnv,
  identity: Identity,
): Promise<Role> {
  if (!env.DB) return identity.role;
  try {
    const member = await env.DB.prepare(
      "SELECT role FROM members WHERE user_id = ? AND company_id = ?",
    )
      .bind(identity.userId, identity.companyId)
      .first<{ role: string }>();
    return member ? role(member.role) : identity.role;
  } catch {
    return identity.role;
  }
}

/**
 * The REST surface is used by first-party clients only. It is guarded by the
 * internal token rather than a user session so it never leaks user data.
 */
export function requireInternal(request: Request, env: AppEnv): Identity {
  const token = bearerToken(request);
  const expected = env.INTERNAL_TOKEN ?? env.DEV_TOKEN;
  if (!expected || !token || !constantTimeEqual(token, expected)) {
    throw new HttpError(401, "An internal API token is required");
  }
  const companyId =
    request.headers.get("x-internal-company") ??
    env.INTERNAL_COMPANY_ID ??
    "dev-company";
  return {
    userId: request.headers.get("x-internal-user") ?? "internal-service",
    companyId,
    role: "owner",
    scopes: ["mcp:tools"],
    clientId: "internal",
    email: "internal@example.test",
  };
}

export function requireRole(identity: Identity, roles: Role[]): void {
  if (!roles.includes(identity.role)) {
    throw new HttpError(403, `Requires one of these roles: ${roles.join(", ")}`);
  }
}

export function unauthorizedResponse(request: Request, env: AppEnv): Response {
  const origin = new URL(request.url).origin;
  const metadata = env.AUTH_AUDIENCE
    ? new URL("/.well-known/oauth-protected-resource", origin).href
    : undefined;
  return Response.json(
    { error: "unauthorized", message: "Sign in to use Stockroom." },
    {
      status: 401,
      headers: metadata
        ? { "www-authenticate": `Bearer resource_metadata="${metadata}"` }
        : {},
    },
  );
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json(
      {
        error: error.status === 403 ? "forbidden" : "request_error",
        message: error.message,
      },
      { status: error.status },
    );
  }
  console.error("stockroom request failed", error);
  return Response.json(
    { error: "internal_error", message: "The request could not be completed." },
    { status: 500 },
  );
}
