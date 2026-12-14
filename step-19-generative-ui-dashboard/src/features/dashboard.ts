import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { authenticatePrincipal } from "../auth";
import { guardedTool, text } from "../core";
import { getCompanyPlan } from "../db/billing";
import { getSalesSummary, getSettings, listOrders } from "../db/sales";
import { listEventRows } from "../lib/events";
import type { AppEnv, Identity } from "../types";

export async function dashboardData(env: AppEnv, identity: Identity) {
  const year = new Date().getUTCFullYear();
  const summary = await getSalesSummary(env, identity.companyId, year, 12);
  const settings = await getSettings(env, identity.companyId);
  const orders = await listOrders(env, identity.companyId, 10);
  const events = await listEventRows(env, identity.companyId, 10);
  const plan = await getCompanyPlan(env, identity.companyId);
  return {
    summary: {
      ...summary,
      targetCents: settings.salesTargetCents,
      hitTarget: summary.totalCents >= settings.salesTargetCents,
    },
    orders: orders.orders,
    events,
    plan: plan.plan,
    limit: plan.limit,
  };
}

export async function dashboardPayload(env: AppEnv, request: Request): Promise<unknown> {
  const identity = await authenticatePrincipal(request, env);
  return dashboardData(env, identity);
}

export function registerDashboardTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  mcp.registerTool(
    "get_dashboard",
    {
      title: "Get dashboard",
      description:
        "Return an intent-driven dashboard for this company: sales summary, recent orders, recent events and plan usage, ready for the dashboard widget.",
      inputSchema: z.object({}),
    },
    (async () =>
      guardedTool("get_dashboard", env, identity, 1, async () => {
        const data = await dashboardData(env, identity);
        return text("Dashboard ready.", data, "dashboard");
      })) as never,
  );
}
