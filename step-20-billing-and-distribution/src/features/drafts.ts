import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { HttpError } from "../auth";
import { guardedTool, text, type ToolOutput, userState } from "../core";
import { createOrder } from "../db/sales";
import { emitOrderEvents } from "../lib/events";
import type { AppEnv, Draft, DraftLine, Identity } from "../types";

export function registerDraftTools(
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
    "create_draft_order",
    {
      title: "Create or update draft order",
      description:
        "Save a draft order for yourself. Drafts live in a Durable Object, so they survive Worker restarts and stay private to you inside your company.",
      inputSchema: z.object({
        customer: z.string().min(1).max(200),
        currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
        lines: z
          .array(
            z.object({
              product: z.string().min(1).max(200),
              quantity: z.number().int().min(1).max(100_000),
              unitCents: z.number().int().min(0).max(100_000_000),
            }),
          )
          .min(1)
          .max(100),
      }),
    },
    1,
    async ({ customer, currency, lines }) => {
      const draft: Draft = {
        companyId: identity.companyId,
        userId: identity.userId,
        customer,
        currency: (currency ?? "USD").toUpperCase(),
        lines: lines as DraftLine[],
        updatedAt: new Date().toISOString(),
      };
      await userState(env, identity).saveDraft(draft);
      return text("Draft order saved.", { draft }, "form");
    },
  );

  tool(
    "get_draft_order",
    {
      title: "Get draft order",
      description: "Return your current draft order, if you have one.",
      inputSchema: z.object({}),
    },
    1,
    async () => {
      const draft = await userState(env, identity).getDraft();
      return text(draft ? "Draft order found." : "No draft order.", { draft }, "form");
    },
  );

  tool(
    "clear_draft_order",
    {
      title: "Clear draft order",
      description: "Delete your current draft order.",
      inputSchema: z.object({}),
    },
    1,
    async () => {
      await userState(env, identity).clearDraft();
      return text("Draft order cleared.");
    },
  );

  tool(
    "finalize_draft_order",
    {
      title: "Finalize draft order",
      description:
        "Turn your draft into a real order and clear the draft. Ask the user before calling this, because it creates a record.",
      inputSchema: z.object({}),
    },
    2,
    async () => {
      const user = userState(env, identity);
      const draft = await user.getDraft();
      if (!draft) throw new HttpError(400, "There is no draft order to finalize.");
      const totalCents = draft.lines.reduce(
        (sum, line) => sum + line.quantity * line.unitCents,
        0,
      );
      const order = await createOrder(env, {
        companyId: identity.companyId,
        userId: identity.userId,
        customer: draft.customer,
        totalCents,
        currency: draft.currency,
        note: draft.lines.map((line) => `${line.quantity}x ${line.product}`).join(", "),
      });
      await emitOrderEvents(env, identity, {
        id: order.id,
        customer: order.customer,
        totalCents: order.totalCents,
        currency: draft.currency,
      });
      await user.clearDraft();
      return text(`Finalized order ${order.id}.`, { order }, "table");
    },
  );
}
