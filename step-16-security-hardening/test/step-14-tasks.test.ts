import { describe, expect, it } from "vitest";

import { callTool, mcpResult } from "./helpers";

describe("step 14: tasks", () => {
  it("answers tasks/get for a report", async () => {
    const started = await callTool("start_sales_report", {
      year: new Date().getUTCFullYear(),
    });
    const runId = started.structuredContent?.report?.runId as string;
    expect(runId).toBeTruthy();

    const result = await mcpResult("tasks/get", { taskId: runId });
    const task = (result.task ?? result) as { taskId?: string; id?: string };
    expect(task.taskId ?? task.id).toBe(runId);
  });

  it("reports an unknown task as an error", async () => {
    await expect(mcpResult("tasks/get", { taskId: "missing-task" })).rejects.toThrow();
  });
});
