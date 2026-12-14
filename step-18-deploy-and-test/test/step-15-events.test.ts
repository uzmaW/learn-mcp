import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 15: events", () => {
  it("publishes the event tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("subscribe_events");
    expect(tools).toContain("unsubscribe_events");
    expect(tools).toContain("list_subscriptions");
    expect(tools).toContain("list_recent_events");
  });

  it("emits an event when an order is created", async () => {
    await callTool("create_order", {
      customer: "Event Customer",
      lines: [{ product: "Crate", quantity: 1, unitCents: 100 }],
    });
    const events = await callTool("list_recent_events", {});
    const rows = (events.structuredContent?.events ?? []) as Array<{ type: string }>;
    expect(rows.some((event) => event.type === "order.created")).toBe(true);
  });

  it("stores a subscription", async () => {
    const saved = await callTool("subscribe_events", {
      type: "order.created",
      url: "https://example.test/hook",
      mode: "poll",
    });
    expect(saved.isError).toBeUndefined();

    const listed = await callTool("list_subscriptions", {});
    const subscriptions = (listed.structuredContent?.subscriptions ?? []) as Array<{
      type: string;
    }>;
    expect(subscriptions.some((subscription) => subscription.type === "order.created")).toBe(
      true,
    );
  });
});
