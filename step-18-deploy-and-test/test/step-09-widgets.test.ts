import { describe, expect, it } from "vitest";

import { api, mcpResult } from "./helpers";

describe("step 09: MCP Apps widgets", () => {
  it("publishes the widget resources", async () => {
    const result = await mcpResult("resources/list", {});
    const resources = (result.resources ?? []) as Array<{ uri: string }>;
    expect(resources.some((resource) => resource.uri === "ui://stockroom/kpi.html")).toBe(
      true,
    );
    expect(resources.some((resource) => resource.uri === "ui://stockroom/dashboard.html")).toBe(
      true,
    );
  });

  it("serves the hosted dashboard page", async () => {
    const response = await api("/ui/dashboard");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("<html");
  });

  it("serves a widget page", async () => {
    const response = await api("/ui/widget/kpi");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("<html");
  });
});
