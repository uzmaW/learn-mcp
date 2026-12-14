import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { guardedTool, text, type ToolOutput } from "../core";
import {
  createOrder,
  getOrder,
  getSalesSummary,
  getSettings,
  listCustomers,
  listOrders,
  listProducts,
  type OrderLine,
} from "../db/sales";
import { emitOrderEvents } from "../lib/events";
import type { AppEnv, Identity } from "../types";

export function registerSalesReadTools(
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
    units: number,
    handler: (input: z.infer<S>) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>) =>
        guardedTool(name, env, identity, units, () => handler(input))) as never,
    );
  };

  tool(
    "get_sales_summary",
    {
      title: "Get sales summary",
      description:
        "Summarize this company's orders for a year, with a monthly and a per-customer breakdown.",
      inputSchema: z.object({
        year: z.number().int().min(2000).max(2100).optional(),
        months: z.number().int().min(1).max(36).optional(),
      }),
    },
    1,
    async ({ year, months }) => {
      const selectedYear = year ?? new Date().getUTCFullYear();
      const summary = await getSalesSummary(env, identity.companyId, selectedYear, months ?? 12);
      const settings = await getSettings(env, identity.companyId);
      return text(
        `${selectedYear}: ${summary.orderCount} orders, ${(summary.totalCents / 100).toFixed(2)} USD.`,
        {
          summary: {
            ...summary,
            targetCents: settings.salesTargetCents,
            hitTarget: summary.totalCents >= settings.salesTargetCents,
          },
        },
        "chart",
      );
    },
  );

  tool(
    "list_orders",
    {
      title: "List orders",
      description:
        "List this company's most recent orders, newest first. Pass the cursor from the previous page to continue.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
        cursor: z.string().optional(),
      }),
    },
    1,
    async ({ limit, cursor }) => {
      const page = await listOrders(env, identity.companyId, limit ?? 20, cursor);
      return text(
        `Returned ${page.orders.length} orders.`,
        { orders: page.orders, nextCursor: page.nextCursor },
        "table",
      );
    },
  );

  tool(
    "list_customers",
    {
      title: "List customers",
      description: "List this company's customers with their order count and total spend.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    1,
    async ({ limit }) => {
      const customers = await listCustomers(env, identity.companyId, limit ?? 20);
      return text(`Returned ${customers.length} customers.`, { customers }, "table");
    },
  );

  tool(
    "list_products",
    {
      title: "List products",
      description: "List this company's products and their prices.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    1,
    async ({ limit }) => {
      const products = await listProducts(env, identity.companyId, limit ?? 20);
      return text(`Returned ${products.length} products.`, { products }, "table");
    },
  );
}

export function registerSalesWriteTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  mcp.registerTool(
    "create_order",
    {
      title: "Create order",
      description:
        "Record a new order for this company. Give either order lines or a total, and the order is stored with its items in one transaction.",
      inputSchema: z.object({
        customer: z.string().min(1).max(200),
        lines: z
          .array(
            z.object({
              product: z.string().min(1).max(200),
              quantity: z.number().int().min(1).max(100_000),
              unitCents: z.number().int().min(0).max(100_000_000),
            }),
          )
          .min(1)
          .max(100)
          .optional(),
        totalCents: z.number().int().min(0).max(1_000_000_000).optional(),
        currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
        note: z.string().max(2000).optional(),
      }),
    },
    (async (input: {
      customer: string;
      lines?: OrderLine[];
      totalCents?: number;
      currency?: string;
      note?: string;
    }) =>
      guardedTool("create_order", env, identity, 1, async () => {
        const order = await createOrder(env, {
          companyId: identity.companyId,
          userId: identity.userId,
          customer: input.customer,
          lines: input.lines,
          totalCents: input.totalCents,
          currency: input.currency ?? "USD",
          note: input.note ?? "",
        });
        await emitOrderEvents(env, identity, {
          id: order.id,
          customer: order.customer,
          totalCents: order.totalCents,
          currency: order.currency,
        });
        return text(
          `Created order ${order.id} for ${order.customer}.`,
          { order },
          "table",
        );
      })) as never,
  );

  mcp.registerTool(
    "get_order",
    {
      title: "Get order",
      description: "Return one order of this company by its id.",
      inputSchema: z.object({ orderId: z.string().min(1) }),
    },
    (async (input: { orderId: string }) =>
      guardedTool("get_order", env, identity, 1, async () => {
        const order = await getOrder(env, identity.companyId, input.orderId);
        if (!order) {
          return {
            content: [{ type: "text", text: `Order ${input.orderId} was not found.` }],
            isError: true,
          };
        }
        return text(`Order ${order.id} for ${order.customer}.`, { order }, "table");
      })) as never,
  );
}
