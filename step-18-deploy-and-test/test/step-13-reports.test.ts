import { describe, expect, it } from "vitest";

import { callTool, listTools } from "./helpers";

describe("step 13: workflows", () => {
  it("publishes the report tools", async () => {
    const tools = await listTools();
    expect(tools).toContain("start_sales_report");
    expect(tools).toContain("get_report_status");
    expect(tools).toContain("approve_sales_report");
    expect(tools).toContain("list_reports");
  });

  it("starts a report and can poll its status", async () => {
    const started = await callTool("start_sales_report", {
      year: new Date().getUTCFullYear(),
    });
    expect(started.isError).toBeUndefined();
    const record = started.structuredContent?.report as { runId: string; status: string };
    expect(record.runId).toBeTruthy();

    const status = await callTool("get_report_status", { runId: record.runId });
    expect(status.isError).toBeUndefined();
    const report = status.structuredContent?.report as { status: string };
    expect(["working", "input_required", "completed", "failed"]).toContain(report.status);
  });

  it("lists the reports of the company", async () => {
    const listed = await callTool("list_reports", {});
    expect(listed.isError).toBeUndefined();
    expect(Array.isArray(listed.structuredContent?.reports)).toBe(true);
  });
});
