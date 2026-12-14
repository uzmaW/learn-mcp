import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 05: relational sales data", () => {
  it("publishes the sales read tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("get_sales_summary");
    expect(tools).toContain("list_orders");
    expect(tools).toContain("list_customers");
    expect(tools).toContain("list_products");
  });

  it("returns an empty summary for a fresh company", async () => {
    const result = await callTool("get_sales_summary", {
      year: new Date().getUTCFullYear(),
    });
    expect(result.isError).toBeUndefined();
    const summary = result.structuredContent?.summary as {
      orderCount: number;
      totalCents: number;
    };
    expect(summary.orderCount).toBe(0);
    expect(summary.totalCents).toBe(0);
  });

  it("lists customers and products", async () => {
    const customers = await callTool("list_customers", {});
    expect(customers.isError).toBeUndefined();
    expect(Array.isArray(customers.structuredContent?.customers)).toBe(true);

    const products = await callTool("list_products", {});
    expect(products.isError).toBeUndefined();
    expect(Array.isArray(products.structuredContent?.products)).toBe(true);
  });
});
