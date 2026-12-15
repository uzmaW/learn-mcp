import { describe, expect, it } from "vitest";

import { api, callTool, listTools } from "./helpers";

describe("step 19: dashboard", () => {
  it("publishes the dashboard tool", async () => {
    const tools = await listTools();
    expect(tools).toContain("get_dashboard");
  });

  it("returns a dashboard with sales, orders and plan", async () => {
    const result = await callTool("get_dashboard", {});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.summary).toBeTruthy();
    expect(result.structuredContent?.plan).toBeTruthy();
    expect(Array.isArray(result.structuredContent?.orders)).toBe(true);
  });

  it("serves the same data on the dashboard endpoint", async () => {
    const response = await api("/dashboard", {
      headers: { authorization: "Bearer test-token" },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { summary?: unknown };
    expect(body.summary).toBeTruthy();
  });
});
