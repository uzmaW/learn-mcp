import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 06: production writes", () => {
  it("publishes the write tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("create_order");
    expect(tools).toContain("get_order");
  });

  it("stores an order and reads it back", async () => {
    const created = await callTool("create_order", {
      customer: "Globex",
      lines: [{ product: "Crate", quantity: 2, unitCents: 125 }],
    });
    expect(created.isError).toBeUndefined();
    const order = created.structuredContent?.order as {
      id: string;
      totalCents: number;
      itemCount: number;
    };
    expect(order.totalCents).toBe(250);
    expect(order.itemCount).toBe(1);

    const fetched = await callTool("get_order", { orderId: order.id });
    expect(fetched.isError).toBeUndefined();
    expect((fetched.structuredContent?.order as { id: string }).id).toBe(order.id);
  });

  it("lists the order and reports it in the summary", async () => {
    const listed = await callTool("list_orders", { limit: 10 });
    const orders = (listed.structuredContent?.orders ?? []) as Array<{ customer: string }>;
    expect(orders.some((order) => order.customer === "Globex")).toBe(true);

    const summary = await callTool("get_sales_summary", {
      year: new Date().getUTCFullYear(),
    });
    const data = summary.structuredContent?.summary as { orderCount: number };
    expect(data.orderCount).toBeGreaterThan(0);
  });

  it("rejects an order without a customer", async () => {
    const result = await callTool("create_order", { customer: "" });
    expect(result.isError).toBe(true);
  });
});
