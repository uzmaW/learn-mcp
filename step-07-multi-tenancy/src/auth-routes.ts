import { HttpError, createSession, hashPassword, verifyPassword } from "./auth";
import type { AppEnv, Identity } from "./types";

interface Credentials {
  email: string;
  password: string;
  name?: string;
  companyName?: string;
}

async function readJson(request: Request): Promise<Credentials> {
  try {
    const body = (await request.json()) as Credentials;
    return {
      email: String(body.email ?? "").trim().toLowerCase(),
      password: String(body.password ?? ""),
      name: body.name ? String(body.name) : undefined,
      companyName: body.companyName ? String(body.companyName) : undefined,
    };
  } catch {
    throw new HttpError(400, "The request body must be JSON.");
  }
}

async function findUser(env: AppEnv, email: string) {
  return env.DB.prepare(
    "SELECT id, email, name, password_hash FROM users WHERE email = ?",
  )
    .bind(email)
    .first<{ id: string; email: string; name: string; password_hash: string }>();
}

export async function signUp(request: Request, env: AppEnv): Promise<Response> {
  const credentials = await readJson(request);
  if (!credentials.email.includes("@")) {
    throw new HttpError(400, "A valid email address is required.");
  }
  if (credentials.password.length < 8) {
    throw new HttpError(400, "The password must have at least 8 characters.");
  }
  if (await findUser(env, credentials.email)) {
    throw new HttpError(409, "An account with that email already exists.");
  }

  const userId = crypto.randomUUID();
  const companyId = crypto.randomUUID();
  const companyName = credentials.companyName ?? `${credentials.name ?? credentials.email} workspace`;
  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(
      userId,
      credentials.email,
      credentials.name ?? credentials.email.split("@")[0],
      await hashPassword(credentials.password),
      now,
    ),
    env.DB.prepare(
      "INSERT INTO companies (id, name, created_at) VALUES (?, ?, ?)",
    ).bind(companyId, companyName, now),
    env.DB.prepare(
      "INSERT INTO members (user_id, company_id, role, created_at) VALUES (?, ?, ?, ?)",
    ).bind(userId, companyId, "owner", now),
  ]);

  const session = await createSession(env, {
    userId,
    companyId,
    role: "owner",
    email: credentials.email,
  });

  return Response.json(
    {
      user: { id: userId, email: credentials.email, name: credentials.name ?? null },
      company: { id: companyId, name: companyName },
      role: "owner",
      token: session.token,
      expiresAt: session.expiresAt,
    },
    { status: 201 },
  );
}

export async function signIn(request: Request, env: AppEnv): Promise<Response> {
  const credentials = await readJson(request);
  const user = await findUser(env, credentials.email);
  if (!user || !(await verifyPassword(credentials.password, user.password_hash))) {
    throw new HttpError(401, "The email or password is wrong.");
  }

  const membership = await env.DB.prepare(
    "SELECT company_id, role FROM members WHERE user_id = ? ORDER BY created_at LIMIT 1",
  )
    .bind(user.id)
    .first<{ company_id: string; role: string }>();

  if (!membership) {
    throw new HttpError(403, "This account does not belong to a company yet.");
  }

  const session = await createSession(env, {
    userId: user.id,
    companyId: membership.company_id,
    role: membership.role as Identity["role"],
    email: user.email,
  });

  return Response.json({
    user: { id: user.id, email: user.email, name: user.name },
    companyId: membership.company_id,
    role: membership.role,
    token: session.token,
    expiresAt: session.expiresAt,
  });
}

export async function signOut(request: Request, env: AppEnv): Promise<Response> {
  const header = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  if (token) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token),
    );
    const hash = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
  }
  return Response.json({ signedOut: true });
}

export async function me(request: Request, env: AppEnv): Promise<Response> {
  const { authenticate } = await import("./auth");
  const identity = await authenticate(request, env);
  const companies = await env.DB.prepare(
    `SELECT c.id, c.name, m.role FROM members m
     JOIN companies c ON c.id = m.company_id
     WHERE m.user_id = ? ORDER BY c.name`,
  )
    .bind(identity.userId)
    .all<{ id: string; name: string; role: string }>();
  return Response.json({
    userId: identity.userId,
    email: identity.email ?? null,
    companyId: identity.companyId,
    role: identity.role,
    scopes: identity.scopes,
    companies: companies.results,
  });
}
