import { describe, expect, it } from "vitest";

import { api, callTool } from "./helpers";

describe("step 21: capstone", () => {
  it("refuses the REST API without the internal token", async () => {
    const response = await api("/api/orders");
    expect(response.status).toBe(401);
  });

  it("creates and lists orders over REST", async () => {
    const headers = {
      authorization: "Bearer internal-test-token",
      "x-internal-company": "acme",
    };
    const created = await api("/api/orders", {
      method: "POST",
      headers,
      body: JSON.stringify({ customer: "REST Customer", totalCents: 1200 }),
    });
    expect(created.status).toBe(201);

    const listed = await api("/api/orders?limit=5", { headers });
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { orders?: Array<{ customer: string }> };
    expect(body.orders?.some((order) => order.customer === "REST Customer")).toBe(true);
  });

  it("returns the sales summary over REST", async () => {
    const response = await api("/api/summary", {
      headers: { authorization: "Bearer internal-test-token" },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { summary?: { orderCount?: number } };
    expect(typeof body.summary?.orderCount).toBe("number");
  });

  it("still serves the MCP tools", async () => {
    const result = await callTool("whoami");
    expect(result.structuredContent?.companyId).toBe("acme");
  });
});
