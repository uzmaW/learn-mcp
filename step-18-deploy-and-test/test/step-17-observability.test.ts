import { describe, expect, it } from "vitest";

import { api, callTool, listTools } from "./helpers";

describe("step 17: observability", () => {
  it("publishes the metrics tool", async () => {
    const tools = await listTools();
    expect(tools).toContain("server_metrics");
  });

  it("returns server counters", async () => {
    const result = await callTool("server_metrics", {});
    expect(result.isError).toBeUndefined();
    const metrics = result.structuredContent?.metrics as {
      toolCalls: number;
      failures: number;
    };
    expect(typeof metrics.toolCalls).toBe("number");
    expect(typeof metrics.failures).toBe("number");
  });

  it("serves the metrics endpoint", async () => {
    const response = await api("/metrics", {
      headers: { authorization: "Bearer test-token" },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { toolCalls?: number };
    expect(typeof body.toolCalls).toBe("number");
  });
});
