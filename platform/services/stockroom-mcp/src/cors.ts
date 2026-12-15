import {
  CORS_ALLOWED_HEADERS,
  CORS_HEADERS,
  MCP_HEADERS,
} from "./contracts";

export interface CorsConfig {
  allowedOrigins: string[];
  allowCredentials: boolean;
  maxAgeSeconds: number;
}

export function corsConfig(raw?: string): CorsConfig {
  const allowedOrigins = (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return {
    allowedOrigins: allowedOrigins.length > 0 ? allowedOrigins : ["http://127.0.0.1:8830"],
    allowCredentials: false,
    maxAgeSeconds: 600,
  };
}

export function isAllowedOrigin(origin: string | null, config: CorsConfig): boolean {
  if (!origin) return false;
  return config.allowedOrigins.includes(origin);
}

export function corsHeaders(origin: string | null, config: CorsConfig): Headers {
  const headers = new Headers();
  headers.set(CORS_HEADERS.vary, "Origin");
  if (!isAllowedOrigin(origin, config)) return headers;
  headers.set(CORS_HEADERS.allowOrigin, origin as string);
  headers.set(CORS_HEADERS.allowHeaders, CORS_ALLOWED_HEADERS);
  headers.set(
    CORS_HEADERS.allowMethods,
    "GET, POST, OPTIONS, DELETE",
  );
  headers.set(
    CORS_HEADERS.exposeHeaders,
    [
      MCP_HEADERS.sessionId,
      MCP_HEADERS.requestId,
      "www-authenticate",
      "content-type",
    ].join(", "),
  );
  headers.set(CORS_HEADERS.maxAge, String(config.maxAgeSeconds));
  if (config.allowCredentials) headers.set(CORS_HEADERS.allowCredentials, "true");
  return headers;
}

export function preflightResponse(
  request: Request,
  config: CorsConfig,
): Response {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin, config)) {
    return new Response(null, { status: 403, headers: corsHeaders(null, config) });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin, config) });
}

export function withCors(
  response: Response,
  request: Request,
  config: CorsConfig,
): Response {
  const origin = request.headers.get("origin");
  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(origin, config)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
