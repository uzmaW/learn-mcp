export interface CorsConfig {
  allowedOrigins: string[];
  maxAgeSeconds: number;
}

export const CORS_ALLOWED_HEADERS = [
  "authorization",
  "content-type",
  "accept",
  "mcp-protocol-version",
  "mcp-method",
  "mcp-name",
].join(", ");

export function corsConfig(raw?: string): CorsConfig {
  const allowedOrigins = (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return {
    allowedOrigins,
    maxAgeSeconds: 600,
  };
}

export function isAllowedOrigin(origin: string | null, config: CorsConfig): boolean {
  if (!origin) return false;
  return config.allowedOrigins.includes(origin);
}

export function corsHeaders(origin: string | null, config: CorsConfig): Headers {
  const headers = new Headers();
  headers.set("vary", "Origin");
  if (!isAllowedOrigin(origin, config)) return headers;
  headers.set("access-control-allow-origin", origin as string);
  headers.set("access-control-allow-headers", CORS_ALLOWED_HEADERS);
  headers.set("access-control-allow-methods", "GET, POST, OPTIONS, DELETE");
  headers.set(
    "access-control-expose-headers",
    "content-type, mcp-session-id, x-request-id, www-authenticate",
  );
  headers.set("access-control-max-age", String(config.maxAgeSeconds));
  return headers;
}

export function preflightResponse(request: Request, config: CorsConfig): Response {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin, config)) {
    return new Response(null, { status: 403, headers: corsHeaders(null, config) });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin, config) });
}

export function withCors(response: Response, request: Request, config: CorsConfig): Response {
  const origin = request.headers.get("origin");
  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(origin, config)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
