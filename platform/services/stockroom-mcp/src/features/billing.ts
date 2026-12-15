import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { HttpError, requireRole } from "../auth";
import { companyMeter, guardedTool, text, type ToolOutput } from "../core";
import { getCompanyPlan, recordCheckout, setCompanyPlan } from "../db/billing";
import { monthKey } from "../lib/events";
import type { AppEnv, Identity } from "../types";

export function registerBillingTools(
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
    "get_plan_usage",
    {
      title: "Get plan and usage",
      description:
        "Show this company's plan, the tool units used this month and how many are left.",
      inputSchema: z.object({}),
    },
    async () => {
      const plan = await getCompanyPlan(env, identity.companyId);
      const used = env.COMPANY_METER
        ? await companyMeter(env, identity.companyId).getUsage(monthKey())
        : 0;
      return text(
        `${plan.plan} plan: ${used}/${plan.limit} units used this month.`,
        {
          plan: plan.plan,
          used,
          limit: plan.limit,
          remaining: Math.max(0, plan.limit - used),
        },
        "plan",
      );
    },
  );

  tool(
    "upgrade_plan",
    {
      title: "Upgrade plan",
      description:
        "Move this company to the Pro or Team plan. Owners only. Without a billing provider the upgrade is applied locally so the flow can be tested.",
      inputSchema: z.object({ plan: z.enum(["pro", "team"]) }),
    },
    async ({ plan }) => {
      requireRole(identity, ["owner"]);
      const price = plan === "pro" ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_TEAM;
      const stripeSecret = env.STRIPE_SECRET_KEY ?? env.STRIPE_SECRET;

      if (!stripeSecret || !price) {
        if (env.DEV_TOKEN) {
          const applied = await setCompanyPlan(env, identity.companyId, plan);
          return text(
            `Local upgrade to ${plan} applied.`,
            { plan: applied.plan, limit: applied.limit, local: true },
            "plan",
          );
        }
        throw new HttpError(503, "Billing is not configured.");
      }

      const checkoutBaseUrl = env.CHECKOUT_BASE_URL ?? "https://example.com";
      if (!checkoutBaseUrl.startsWith("https://")) {
        throw new HttpError(503, "CHECKOUT_BASE_URL must use HTTPS.");
      }
      const form = new URLSearchParams();
      form.set("mode", "subscription");
      form.set("line_items[0][price]", price);
      form.set("line_items[0][quantity]", "1");
      form.set("success_url", `${checkoutBaseUrl}/success`);
      form.set("cancel_url", `${checkoutBaseUrl}/cancel`);
      form.set("client_reference_id", identity.companyId);
      form.set("metadata[company_id]", identity.companyId);
      form.set("metadata[plan_id]", plan);

      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${stripeSecret}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: form,
      });
      if (!response.ok) {
        throw new HttpError(502, "Stripe checkout could not be created.");
      }
      const session = (await response.json()) as { id: string; url: string };
      await recordCheckout(env, identity.companyId, session.id, plan);
      return text(
        `Checkout ready for ${plan}.`,
        { plan, checkoutId: session.id, url: session.url },
        "plan",
      );
    },
  );
}
