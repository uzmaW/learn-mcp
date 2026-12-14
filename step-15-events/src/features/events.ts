import type { McpServer, Notification } from "@modelcontextprotocol/server";
import { INVALID_PARAMS, ProtocolError } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { HttpError } from "../auth";
import { companyMeter, guardedTool, text, type ToolOutput, userState } from "../core";
import { listEventRows, monthKey } from "../lib/events";
import type { AppEnv, Identity } from "../types";

export function eventDescriptors() {
  return [
    {
      name: "order.created",
      description: "Fires after an order is created for this company.",
      delivery: ["poll", "stream", "webhook"],
      inputSchema: { type: "object", properties: {} },
      payloadSchema: {
        type: "object",
        properties: {
          orderId: { type: "string" },
          customer: { type: "string" },
          totalCents: { type: "number" },
          currency: { type: "string" },
        },
        required: ["orderId", "totalCents", "currency"],
      },
    },
    {
      name: "sales.threshold_reached",
      description: "Fires once when the month's sales cross the configured threshold.",
      delivery: ["poll", "stream", "webhook"],
      inputSchema: { type: "object", properties: {} },
      payloadSchema: {
        type: "object",
        properties: {
          month: { type: "string" },
          totalCents: { type: "number" },
          thresholdCents: { type: "number" },
        },
        required: ["month", "totalCents", "thresholdCents"],
      },
    },
  ];
}

function occurrence(event: {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}) {
  return {
    eventId: event.id,
    name: event.type,
    timestamp: event.createdAt,
    data: event.payload,
    cursor: `evt:${event.id}`,
  };
}

type EventOccurrence = ReturnType<typeof occurrence>;

async function readEventRows(
  env: AppEnv,
  identity: Identity,
  name: string,
  cursor: string | null,
  limit: number,
): Promise<{
  events: EventOccurrence[];
  cursor: string;
  hasMore: boolean;
  truncated: boolean;
}> {
  if (cursor === null) {
    return {
      events: [],
      cursor: `now:${new Date().toISOString()}`,
      hasMore: false,
      truncated: false,
    };
  }

  const rows = await listEventRows(env, identity.companyId, limit + 1);
  const matching = rows
    .filter((event) => event.type === name)
    .filter((event) => (cursor.startsWith("now:") ? true : `evt:${event.id}` !== cursor))
    .slice(0, limit + 1);

  const hasMore = matching.length > limit;
  const events = matching.slice(0, limit).map((event) =>
    occurrence({
      id: event.id,
      type: event.type,
      payload: event.payload,
      createdAt: event.createdAt,
    }),
  );
  return {
    events,
    cursor: events.at(-1)?.cursor ?? cursor,
    hasMore,
    truncated: false,
  };
}

export function registerEventTools(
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
    "subscribe_events",
    {
      title: "Subscribe to events",
      description:
        "Register a webhook subscription for this company's events. The secret must start with whsec_ and be base64 of 24 to 64 random bytes.",
      inputSchema: z.object({
        type: z.enum(["order.created", "sales.threshold_reached", "all"]).default("all"),
        mode: z.enum(["webhook", "poll"]).default("poll"),
        url: z.string().url().optional(),
        secret: z.string().min(20).optional(),
      }),
    },
    async (input) => {
      if (input.mode === "webhook") {
        if (!input.url || !input.secret) {
          throw new HttpError(400, "Webhook subscriptions need url and secret.");
        }
        const parsed = new URL(input.url);
        if (parsed.protocol !== "https:") {
          throw new HttpError(400, "Webhook URL must use https.");
        }
        if (!/^whsec_[A-Za-z0-9+/]{32,}={0,2}$/.test(input.secret)) {
          throw new HttpError(400, "Invalid webhook secret.");
        }
      }
      const id = `sub_${crypto.randomUUID()}`;
      const subscriptions = await userState(env, identity).addSubscription({
        id,
        type: input.type,
        url: input.url ?? "",
        mode: input.mode as "webhook" | "poll",
        ...(input.secret ? { secret: input.secret } : {}),
      });
      if (env.COMPANY_METER) {
        await companyMeter(env, identity.companyId).registerSubscriber(identity.userId);
      }
      return text("Subscription saved.", { subscriptions }, "table");
    },
  );

  tool(
    "unsubscribe_events",
    {
      title: "Unsubscribe from events",
      description: "Remove one of your event subscriptions.",
      inputSchema: z.object({ id: z.string().min(1) }),
    },
    async ({ id }) => {
      const subscriptions = await userState(env, identity).removeSubscription(id);
      return text("Subscription removed.", { subscriptions });
    },
  );

  tool(
    "list_subscriptions",
    {
      title: "List event subscriptions",
      description: "List your event subscriptions.",
      inputSchema: z.object({}),
    },
    async () => {
      const subscriptions = await userState(env, identity).listSubscriptions();
      const safe = subscriptions.map((subscription) => ({
        id: subscription.id,
        type: subscription.type,
        mode: subscription.mode,
        url: subscription.url,
      }));
      return text(`Returned ${safe.length} subscriptions.`, { subscriptions: safe }, "table");
    },
  );

  tool(
    "list_recent_events",
    {
      title: "List recent events",
      description:
        "Fallback event feed for clients without Events extension support.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ limit }) => {
      const events = await listEventRows(env, identity.companyId, limit ?? 20);
      return text(`Returned ${events.length} events.`, { events }, "table");
    },
  );
}

export function registerEventHandlers(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  mcp.server.setRequestHandler(
    "events/list",
    { params: z.object({ cursor: z.string().optional() }) },
    async () => ({ resultType: "complete", events: eventDescriptors() }),
  );

  mcp.server.setRequestHandler(
    "events/poll",
    {
      params: z.object({
        name: z.string(),
        arguments: z.record(z.string(), z.unknown()).optional(),
        cursor: z.string().nullable().optional(),
        maxAgeMs: z.number().optional(),
        maxEvents: z.number().int().positive().max(100).optional(),
      }),
    },
    async (params) => {
      const descriptor = eventDescriptors().find((event) => event.name === params.name);
      if (!descriptor) {
        throw new ProtocolError(INVALID_PARAMS, "Unknown event type");
      }
      const limit = params.maxEvents ?? 20;
      const page = await readEventRows(
        env,
        identity,
        params.name,
        params.cursor ?? null,
        limit,
      );
      return {
        resultType: "complete",
        events: page.events,
        cursor: page.cursor,
        truncated: page.truncated,
        hasMore: page.hasMore,
        nextPollMs: 15_000,
      };
    },
  );

  mcp.server.setRequestHandler(
    "events/subscribe",
    {
      params: z.object({
        name: z.string(),
        arguments: z.record(z.string(), z.unknown()).optional(),
        delivery: z.object({
          mode: z.literal("webhook"),
          url: z.string().url(),
          secret: z.string().min(20),
        }),
        cursor: z.string().nullable().optional(),
        ttlMs: z.number().int().positive().optional(),
      }),
    },
    async (params) => {
      const descriptor = eventDescriptors().find((event) => event.name === params.name);
      if (!descriptor) {
        throw new ProtocolError(INVALID_PARAMS, "Unknown event type");
      }
      const url = new URL(params.delivery.url);
      if (url.protocol !== "https:") {
        throw new ProtocolError(INVALID_PARAMS, "Webhook URL must use https");
      }
      if (!/^whsec_[A-Za-z0-9+/]{32,}={0,2}$/.test(params.delivery.secret)) {
        throw new ProtocolError(INVALID_PARAMS, "Invalid webhook secret");
      }
      const key = `${identity.companyId}:${identity.userId}:${params.delivery.url}:${params.name}:${JSON.stringify(params.arguments ?? {})}`;
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(key),
      );
      const id = `sub_${[...new Uint8Array(digest)]
        .slice(0, 12)
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")}`;
      await userState(env, identity).addSubscription({
        id,
        type: params.name,
        url: params.delivery.url,
        mode: "webhook",
        secret: params.delivery.secret,
      });
      const ttl = params.ttlMs ?? 3_600_000;
      return {
        resultType: "complete",
        id,
        refreshBefore: new Date(Date.now() + ttl).toISOString(),
        cursor: params.cursor ?? `now:${monthKey()}`,
        truncated: false,
      };
    },
  );

  mcp.server.setRequestHandler(
    "events/unsubscribe",
    {
      params: z.object({
        name: z.string().optional(),
        id: z.string().optional(),
        delivery: z.object({ url: z.string().url() }).optional(),
      }),
    },
    async (params) => {
      const user = userState(env, identity);
      const subscriptions = await user.listSubscriptions();
      const match = subscriptions.find(
        (subscription) =>
          (params.id && subscription.id === params.id) ||
          (params.name &&
            subscription.type === params.name &&
            (!params.delivery || subscription.url === params.delivery.url)),
      );
      if (match) await user.removeSubscription(match.id);
      return { resultType: "complete" };
    },
  );

  mcp.server.setRequestHandler(
    "events/stream",
    {
      params: z.object({
        name: z.string(),
        arguments: z.record(z.string(), z.unknown()).optional(),
        cursor: z.string().nullable().optional(),
        maxEvents: z.number().int().positive().max(100).optional(),
        durationMs: z.number().int().positive().max(60_000).optional(),
        nextPollMs: z.number().int().positive().max(5_000).optional(),
      }),
    },
    async (params, ctx) => {
      const descriptor = eventDescriptors().find((event) => event.name === params.name);
      if (!descriptor) {
        throw new ProtocolError(INVALID_PARAMS, "Unknown event type");
      }
      const limit = params.maxEvents ?? 20;
      const pollInterval = Math.max(params.nextPollMs ?? 1_000, 250);
      const deadline = Date.now() + (params.durationMs ?? 10_000);
      let cursor = params.cursor ?? `now:${monthKey()}`;
      const streamed: EventOccurrence[] = [];

      while (Date.now() < deadline && !ctx.mcpReq.signal.aborted) {
        const page = await readEventRows(env, identity, params.name, cursor, limit);
        for (const event of page.events) {
          await ctx.mcpReq.notify({
            method: "notifications/event",
            params: {
              name: params.name,
              occurrence: event,
              cursor: page.cursor,
            },
          } as Notification);
          streamed.push(event);
        }
        cursor = page.cursor;
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
      }

      return {
        resultType: "complete",
        events: streamed,
        cursor,
        truncated: false,
        hasMore: false,
        nextPollMs: pollInterval,
      };
    },
  );
}
