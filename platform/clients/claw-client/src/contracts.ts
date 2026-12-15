export const PROTOCOL_VERSION = "2026-07-28";

export const MCP_HEADERS = {
  protocolVersion: "mcp-protocol-version",
  method: "mcp-method",
  name: "mcp-name",
  sessionId: "mcp-session-id",
  requestId: "x-request-id",
} as const;

export const TOOL_NAMES = {
  salesSummary: "get_sales_summary",
  orders: "list_orders",
  events: "list_recent_events",
  plan: "get_plan_usage",
  identity: "whoami",
  knowledgeSearch: "semantic_search",
} as const;

export const WIDGET_URIS = {
  kpi: "ui://stockroom/kpi.html",
  table: "ui://stockroom/table.html",
  chart: "ui://stockroom/chart.html",
  form: "ui://stockroom/form.html",
  report: "ui://stockroom/report.html",
  plan: "ui://stockroom/plan.html",
  dashboard: "ui://stockroom/dashboard.html",
} as const;

export const ERROR_CODES = {
  badRequest: "bad_request",
  unauthorized: "unauthorized",
  forbidden: "forbidden",
  notFound: "not_found",
  rateLimited: "rate_limited",
  upstream: "upstream_error",
} as const;

export const CORS_HEADERS = {
  allowOrigin: "access-control-allow-origin",
  allowHeaders: "access-control-allow-headers",
  allowMethods: "access-control-allow-methods",
  allowCredentials: "access-control-allow-credentials",
  exposeHeaders: "access-control-expose-headers",
  maxAge: "access-control-max-age",
  vary: "vary",
} as const;

export const CORS_ALLOWED_HEADERS = [
  "authorization",
  "content-type",
  "accept",
  MCP_HEADERS.protocolVersion,
  MCP_HEADERS.method,
  MCP_HEADERS.name,
  MCP_HEADERS.sessionId,
  MCP_HEADERS.requestId,
].join(", ");

export const OAUTH_PATHS = {
  authorizationServerMetadata: "/.well-known/oauth-authorization-server",
  protectedResourceMetadata: "/.well-known/oauth-protected-resource",
  authorize: "/authorize",
  token: "/token",
  jwks: "/jwks",
  introspect: "/introspect",
} as const;

export const SCOPES = {
  mcpTools: "mcp:tools",
  mcpUi: "mcp:ui",
} as const;

export const DEFAULT_SCOPE = `${SCOPES.mcpTools} ${SCOPES.mcpUi}`;
