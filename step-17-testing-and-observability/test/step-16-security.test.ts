import { describe, expect, it } from "vitest";

import { api, callTool, listTools } from "./helpers";

describe("step 16: security hardening", () => {
  it("publishes the audit tool", async () => {
    const tools = await listTools();
    expect(tools).toContain("list_audit_log");
  });

  it("sets security headers on every response", async () => {
    const response = await api("/");
    expect(response.headers.get("content-security-policy")).toBeTruthy();
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("records tool calls in the audit log", async () => {
    await callTool("whoami");
    const result = await callTool("list_audit_log", { limit: 10 });
    expect(result.isError).toBeUndefined();
    const entries = (result.structuredContent?.entries ?? []) as Array<{ tool: string }>;
    expect(entries.some((entry) => entry.tool === "whoami")).toBe(true);
  });

  it("refuses the audit log for members", async () => {
    const result = await callTool("list_audit_log", {}, { role: "member" });
    expect(result.isError).toBe(true);
  });
});
