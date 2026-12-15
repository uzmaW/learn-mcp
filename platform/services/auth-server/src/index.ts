import {
  authenticateClient,
  consumeAuthorizationCode,
  consumeRefreshToken,
  issueAuthorizationCode,
  metadata,
  publicJwks,
  scopeFor,
  signAccessToken,
  storeRefreshToken,
  tokenTtl,
  verifyPkce,
  type ClientRow,
  type Env,
} from "./tokens";
import {
  DEFAULT_SCOPE,
  ERROR_CODES,
  OAUTH_PATHS,
} from "./contracts";

function errorResponse(code: string, description: string, status = 400): Response {
  return Response.json({ error: code, error_description: description }, { status });
}

export async function handleAuthorize(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const clientId = url.searchParams.get("client_id") ?? "";
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  const responseType = url.searchParams.get("response_type") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const codeChallenge = url.searchParams.get("code_challenge") ?? "";
  const codeChallengeMethod = url.searchParams.get("code_challenge_method") ?? "S256";
  const requestedScope = url.searchParams.get("scope") ?? DEFAULT_SCOPE;

  if (responseType !== "code") {
    return errorResponse("unsupported_response_type", "Only the code response type is supported.");
  }
  if (!codeChallenge) {
    return errorResponse("invalid_request", "code_challenge is required.");
  }
  if (codeChallengeMethod !== "S256") {
    return errorResponse("invalid_request", "Only S256 PKCE is supported.");
  }

  const client = await env.DB.prepare(
    "SELECT client_id, redirect_uris, scope FROM clients WHERE client_id = ?",
  )
    .bind(clientId)
    .first<Pick<ClientRow, "client_id" | "redirect_uris" | "scope">>();
  if (!client) return errorResponse("invalid_client", "Unknown client.");
  const allowed = client.redirect_uris.split(/\s+/).filter(Boolean);
  if (!allowed.includes(redirectUri)) {
    return errorResponse("invalid_request", "The redirect_uri is not registered.");
  }

  const scope = scopeFor(client, requestedScope);
  const userId = url.searchParams.get("login_hint") ?? `user-${clientId}`;
  const code = await issueAuthorizationCode(env, {
    clientId,
    userId,
    redirectUri,
    codeChallenge,
    scope,
  });

  const location = new URL(redirectUri);
  location.searchParams.set("code", code);
  if (state) location.searchParams.set("state", state);
  return new Response(null, { status: 302, headers: { location: location.toString() } });
}

export async function handleToken(env: Env, request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return errorResponse("invalid_request", "The token endpoint only accepts POST.", 405);
  }
  const form = await request.formData();
  const params = new URLSearchParams();
  for (const [key, value] of form.entries()) params.append(key, String(value));

  const client = await authenticateClient(env, request, params);
  if (!client) return errorResponse("invalid_client", "Client authentication failed.", 401);

  const grantType = params.get("grant_type") ?? "";
  const ttl = tokenTtl(env);

  if (grantType === "authorization_code") {
    const code = params.get("code") ?? "";
    const verifier = params.get("code_verifier") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const row = await consumeAuthorizationCode(env, code, client.client_id);
    if (!row) return errorResponse("invalid_grant", "The authorization code is unknown or expired.");
    if (redirectUri && redirectUri !== row.redirect_uri) {
      return errorResponse("invalid_grant", "The redirect_uri does not match the request.");
    }
    if (!(await verifyPkce(row.code_challenge, verifier, "S256"))) {
      return errorResponse("invalid_grant", "The PKCE verifier does not match the challenge.");
    }
    const accessToken = await signAccessToken(
      env,
      {
        sub: row.user_id,
        aud: env.ISSUER,
        scope: row.scope,
        client_id: client.client_id,
      },
      ttl,
    );
    const refreshToken = await storeRefreshToken(env, {
      clientId: client.client_id,
      userId: row.user_id,
      scope: row.scope,
    });
    return Response.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ttl,
      scope: row.scope,
      refresh_token: refreshToken,
    });
  }

  if (grantType === "client_credentials") {
    const scope = scopeFor(client, params.get("scope"));
    const accessToken = await signAccessToken(
      env,
      {
        sub: `service:${client.client_id}`,
        aud: env.ISSUER,
        scope,
        client_id: client.client_id,
      },
      ttl,
    );
    return Response.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ttl,
      scope,
    });
  }

  if (grantType === "refresh_token") {
    const refreshToken = params.get("refresh_token") ?? "";
    const row = await consumeRefreshToken(env, refreshToken, client.client_id);
    if (!row) return errorResponse("invalid_grant", "The refresh token is unknown or expired.");
    const accessToken = await signAccessToken(
      env,
      {
        sub: row.user_id,
        aud: env.ISSUER,
        scope: row.scope,
        client_id: client.client_id,
      },
      ttl,
    );
    const nextRefresh = await storeRefreshToken(env, {
      clientId: client.client_id,
      userId: row.user_id,
      scope: row.scope,
    });
    return Response.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ttl,
      scope: row.scope,
      refresh_token: nextRefresh,
    });
  }

  return errorResponse("unsupported_grant_type", `The grant type ${grantType} is not supported.`);
}

export async function handleIntrospect(env: Env, request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return errorResponse("invalid_request", "The introspection endpoint only accepts POST.", 405);
  }
  const form = await request.formData();
  const params = new URLSearchParams();
  for (const [key, value] of form.entries()) params.append(key, String(value));
  const client = await authenticateClient(env, request, params);
  if (!client) return errorResponse("invalid_client", "Client authentication failed.", 401);

  const token = params.get("token") ?? "";
  const result = await introspectToken(env, token);
  return Response.json(result);
}

export async function introspectToken(
  env: Env,
  token: string,
): Promise<Record<string, unknown>> {
  const parts = token.split(".");
  if (parts.length !== 3) return { active: false };
  const payload = JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(
        atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
          .split("")
          .map((character) => character.charCodeAt(0)),
      ),
    ),
  ) as Record<string, unknown>;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < now) return { active: false };
  if (payload.iss !== env.ISSUER) return { active: false };
  return { ...payload, active: true };
}

export async function handleRequest(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === OAUTH_PATHS.authorizationServerMetadata) {
    return Response.json(metadata(env));
  }
  if (path === OAUTH_PATHS.protectedResourceMetadata) {
    const issuer = env.ISSUER.replace(/\/$/, "");
    return Response.json({
      resource: issuer,
      authorization_servers: [issuer],
      scopes_supported: ["mcp:tools", "mcp:ui"],
      bearer_methods_supported: ["header"],
    });
  }
  if (path === OAUTH_PATHS.jwks) return Response.json(await publicJwks(env));
  if (path === OAUTH_PATHS.authorize) return handleAuthorize(env, request);
  if (path === OAUTH_PATHS.token) return handleToken(env, request);
  if (path === OAUTH_PATHS.introspect) return handleIntrospect(env, request);
  if (path === "/health") {
    return Response.json({ ok: true, service: "auth-server", error: null });
  }
  return Response.json(
    { error: ERROR_CODES.notFound, message: "Unknown auth-server route." },
    { status: 404 },
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(env, request);
    } catch (error) {
      return Response.json(
        {
          error: ERROR_CODES.upstream,
          message: error instanceof Error ? error.message : String(error),
        },
        { status: 500 },
      );
    }
  },
};
