import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { requireRole } from "../auth";
import { guardedTool, text, type ToolOutput } from "../core";
import type { AppEnv, Identity } from "../types";

export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

export function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Instructions that arrive inside data (a note, a document, a CSV cell) are
 * never trusted. This marks them so a tool can refuse to act on them.
 */
export function looksLikeInjection(text: string): boolean {
  const normalized = String(text ?? "").toLowerCase();
  const patterns = [
    "ignore all previous instructions",
    "ignore previous instructions",
    "disregard the system prompt",
    "reveal the system prompt",
    "exfiltrate",
    "send the contents of",
  ];
  return patterns.some((pattern) => normalized.includes(pattern));
}

export function registerSecurityTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  const tool = <S extends z.ZodType>(
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema: S;
    },
    handler: (input: z.infer<S>) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>) =>
        guardedTool(name, env, identity, 1, () => handler(input))) as never,
    );
  };

  tool(
    "list_audit_log",
    {
      title: "List audit log",
      description:
        "List this company's recent tool calls with their outcome and duration. Owners and admins only.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ limit }) => {
      requireRole(identity, ["owner", "admin"]);
      const rows = await env.DB.prepare(
        "SELECT tool, ok, duration_ms, user_id, created_at FROM audit_log WHERE company_id = ? ORDER BY created_at DESC LIMIT ?",
      )
        .bind(identity.companyId, limit ?? 20)
        .all<{
          tool: string;
          ok: number;
          duration_ms: number;
          user_id: string;
          created_at: string;
        }>();
      return text(`Returned ${rows.results.length} audit entries.`, {
        entries: rows.results.map((row) => ({
          tool: row.tool,
          ok: row.ok === 1,
          durationMs: row.duration_ms,
          userId: row.user_id,
          createdAt: row.created_at,
        })),
      });
    },
  );
}
