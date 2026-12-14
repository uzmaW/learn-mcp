import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 12: queues", () => {
  it("publishes the import tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("import_orders");
    expect(tools).toContain("get_import_status");
  });

  it("accepts a CSV import", async () => {
    const started = await callTool("import_orders", {
      csv: [
        "customer,total_cents,currency,note,created_at",
        "Queue Customer,750,USD,imported,2026-01-01T00:00:00.000Z",
      ].join("\n"),
    });
    expect(started.isError).toBeUndefined();
    const importId = started.structuredContent?.importId as string;
    expect(importId).toBeTruthy();

    const status = await callTool("get_import_status", { importId });
    expect(status.isError).toBeUndefined();
    expect((status.structuredContent?.import as { status: string }).status).toBeTruthy();
  });

  it("rejects a CSV without data rows", async () => {
    const result = await callTool("import_orders", {
      csv: "customer,total_cents,currency,note,created_at\n",
    });
    expect(result.isError).toBe(true);
  });
});
