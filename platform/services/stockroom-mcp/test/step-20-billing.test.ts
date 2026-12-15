import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 20: billing", () => {
  it("publishes the billing tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("get_plan_usage");
    expect(tools).toContain("upgrade_plan");
  });

  it("reports the plan and the limit", async () => {
    const result = await callTool("get_plan_usage", {});
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.plan).toBeTruthy();
    expect(result.structuredContent?.limit).toBeGreaterThan(0);
  });

  it("applies a local upgrade when no billing provider is configured", async () => {
    const result = await callTool("upgrade_plan", { plan: "pro" });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.local).toBe(true);
    expect(result.structuredContent?.plan).toBe("pro");
  });

  it("refuses an upgrade from a member", async () => {
    const result = await callTool("upgrade_plan", { plan: "team" }, { role: "member" });
    expect(result.isError).toBe(true);
  });
});
