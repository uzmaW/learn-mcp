import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { guardedTool, text, type ToolOutput } from "../core";
import type { AppEnv, Identity } from "../types";

export interface ServerMetrics {
  toolCalls: number;
  failures: number;
  averageDurationMs: number;
  companies: number;
  generatedAt: string;
}

export async function collectMetrics(env: AppEnv): Promise<ServerMetrics> {
  const empty: ServerMetrics = {
    toolCalls: 0,
    failures: 0,
    averageDurationMs: 0,
    companies: 0,
    generatedAt: new Date().toISOString(),
  };
  try {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS calls,
              COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS failures,
              COALESCE(AVG(duration_ms), 0) AS average_duration
       FROM audit_log`,
    ).first<{ calls: number; failures: number; average_duration: number }>();
    const companies = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM companies",
    ).first<{ count: number }>();
    return {
      toolCalls: row?.calls ?? 0,
      failures: row?.failures ?? 0,
      averageDurationMs: Math.round(row?.average_duration ?? 0),
      companies: companies?.count ?? 0,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return empty;
  }
}

export async function metricsPayload(env: AppEnv, request: Request): Promise<unknown> {
  const metrics = await collectMetrics(env);
  return {
    ...metrics,
    service: new URL(request.url).pathname,
  };
}

export function registerObservabilityTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  mcp.registerTool(
    "server_metrics",
    {
      title: "Server metrics",
      description:
        "Return this server's tool call counters: how many calls ran, how many failed and the average duration.",
      inputSchema: z.object({}),
    },
    (async () =>
      guardedTool("server_metrics", env, identity, 1, async () => {
        const metrics = await collectMetrics(env);
        return text(
          `${metrics.toolCalls} tool calls, ${metrics.failures} failures, ${metrics.averageDurationMs}ms average.`,
          { metrics },
        );
      })) as never,
  );
}
