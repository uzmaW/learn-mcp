import type { McpServer, ServerContext } from "@modelcontextprotocol/server";
import { INVALID_PARAMS, ProtocolError } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { HttpError, requireRole } from "../auth";
import { guardedTool, text, type ToolOutput } from "../core";
import { getSalesSummary, getSettings } from "../db/sales";
import { createReport, getReport, listReports, updateReport } from "../db/reports";
import type { AppEnv, Identity, ReportRecord } from "../types";

export interface TaskState {
  taskId: string;
  status: "working" | "input_required" | "completed" | "failed" | "cancelled";
  ttl: number;
  ttlMs: number;
  createdAt: string;
  lastUpdatedAt: string;
  pollInterval: number;
  pollIntervalMs: number;
  statusMessage?: string;
}

export function taskState(record: ReportRecord): TaskState {
  return {
    taskId: record.runId,
    status: record.status,
    ttl: 86_400_000,
    ttlMs: 86_400_000,
    createdAt: record.createdAt,
    lastUpdatedAt: record.updatedAt,
    pollInterval: 2_000,
    pollIntervalMs: 2_000,
    ...(record.step ? { statusMessage: record.step } : {}),
  };
}

export function taskPayload(record: ReportRecord): Record<string, unknown> {
  const state = taskState(record);
  return { resultType: "task", ...state, task: state };
}

export function taskResultPayload(record: ReportRecord): Record<string, unknown> {
  const state = taskState(record);
  const payload: Record<string, unknown> = {
    resultType: "complete",
    ...state,
    task: state,
  };
  if (record.status === "completed" && record.summary) {
    payload.result = text(
      `Report ${record.runId} is complete.`,
      { report: record, summary: record.summary },
      "report",
    );
  }
  if (record.status === "failed") {
    payload.error = {
      code: INVALID_PARAMS,
      message: record.error ?? "The report failed.",
    };
  }
  if (record.status === "input_required") {
    payload.inputRequests = {
      approve: {
        type: "elicitation",
        method: "elicitation/create",
        message:
          "This report needs manager approval. Approve it to continue, or decline to cancel.",
        requestedSchema: {
          type: "object",
          properties: {
            approve: { type: "boolean" },
            note: { type: "string" },
          },
          required: ["approve"],
        },
      },
    };
  }
  return payload;
}

export function supportsTasks(ctx: ServerContext): boolean {
  const capabilities = (
    ctx.mcpReq.envelope as
      | { clientCapabilities?: { extensions?: Record<string, unknown> } }
      | undefined
  )?.clientCapabilities;
  return Boolean(capabilities?.extensions?.["io.modelcontextprotocol/tasks"]);
}

export async function startReport(
  env: AppEnv,
  identity: Identity,
  year: number,
  months: number,
): Promise<ReportRecord> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new HttpError(400, "year must be between 2000 and 2100");
  }
  if (!Number.isInteger(months) || months < 1 || months > 36) {
    throw new HttpError(400, "months must be between 1 and 36");
  }
  const runId = crypto.randomUUID();
  await createReport(env, runId, identity.companyId, identity.userId);

  if (!env.REPORTS) {
    const summary = await getSalesSummary(env, identity.companyId, year, months);
    const settings = await getSettings(env, identity.companyId);
    await updateReport(env, runId, {
      status: "completed",
      step: "complete",
      summary: {
        ...summary,
        targetCents: settings.salesTargetCents,
        hitTarget: summary.totalCents >= settings.salesTargetCents,
      },
    });
    const record = await getReport(env, identity.companyId, runId);
    if (!record) throw new HttpError(500, "The report could not be created.");
    return record;
  }

  try {
    await env.REPORTS.create({
      id: runId,
      params: {
        runId,
        companyId: identity.companyId,
        userId: identity.userId,
        role: identity.role,
        year,
        months,
      },
    });
  } catch (error) {
    // Workflows are not always available (local test runtimes, older clients).
    // Fall back to the synchronous path so the report still completes.
    console.warn(
      JSON.stringify({
        runId,
        warning:
          error instanceof Error ? error.message : "Could not start the workflow",
      }),
    );
    const summary = await getSalesSummary(env, identity.companyId, year, months);
    const settings = await getSettings(env, identity.companyId);
    await updateReport(env, runId, {
      status: "completed",
      step: "complete",
      summary: {
        ...summary,
        targetCents: settings.salesTargetCents,
        hitTarget: summary.totalCents >= settings.salesTargetCents,
      },
    });
  }

  const record = await getReport(env, identity.companyId, runId);
  if (!record) throw new HttpError(500, "The report could not be created.");
  return record;
}

export function registerReportTools(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  const tool = <S extends z.ZodType>(
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema: S;
    },
    units: number,
    handler: (input: z.infer<S>, ctx: ServerContext) => Promise<ToolOutput>,
  ) => {
    mcp.registerTool(
      name,
      config as never,
      (async (input: z.infer<S>, ctx: ServerContext) =>
        guardedTool(name, env, identity, units, () =>
          handler(input, ctx),
        )) as never,
    );
  };

  tool(
    "generate_sales_report",
    {
      title: "Generate sales report",
      description:
        "Start a durable year-end sales report. Clients with Tasks support receive a task handle; others receive a run ID to poll.",
      inputSchema: z.object({
        year: z.number().int().min(2000).max(2100).optional(),
        months: z.number().int().min(1).max(36).optional(),
      }),
    },
    5,
    async (input, ctx) => {
      const year = input.year ?? new Date().getUTCFullYear();
      const months = input.months ?? 12;
      const record = await startReport(env, identity, year, months);
      if (supportsTasks(ctx)) {
        return taskPayload(record) as unknown as ToolOutput;
      }
      return text(
        `Started report ${record.runId}. Poll get_report_status until it completes.`,
        { report: record },
        "report",
      );
    },
  );

  tool(
    "start_sales_report",
    {
      title: "Start sales report",
      description:
        "Fallback report starter that always returns a plain run ID, for clients without Tasks support.",
      inputSchema: z.object({
        year: z.number().int().min(2000).max(2100).optional(),
        months: z.number().int().min(1).max(36).optional(),
      }),
    },
    5,
    async (input) => {
      const record = await startReport(
        env,
        identity,
        input.year ?? new Date().getUTCFullYear(),
        input.months ?? 12,
      );
      return text(
        `Started report ${record.runId}. Poll get_report_status until it completes.`,
        { report: record },
        "report",
      );
    },
  );

  tool(
    "get_report_status",
    {
      title: "Get report status",
      description: "Return the status and result of a sales report.",
      inputSchema: z.object({ runId: z.string().min(1) }),
    },
    1,
    async ({ runId }) => {
      const record = await getReport(env, identity.companyId, runId);
      if (!record) throw new HttpError(404, "Report not found.");
      return text(
        `Report ${record.runId} is ${record.status}.`,
        { report: record },
        "report",
      );
    },
  );

  tool(
    "approve_sales_report",
    {
      title: "Approve sales report",
      description:
        "Manager approval for a report that is waiting for approval. Owners and admins only.",
      inputSchema: z.object({
        runId: z.string().min(1),
        approved: z.boolean(),
      }),
    },
    1,
    async ({ runId, approved }) => {
      requireRole(identity, ["owner", "admin"]);
      const record = await getReport(env, identity.companyId, runId);
      if (!record) throw new HttpError(404, "Report not found.");
      if (record.status !== "input_required") {
        throw new HttpError(409, "The report is not waiting for approval.");
      }
      if (env.REPORTS) {
        const instance = await env.REPORTS.get(runId);
        await instance.sendEvent({
          type: "manager-approval",
          payload: { approved, approvedBy: identity.userId },
        });
      } else {
        await updateReport(env, runId, {
          status: approved ? "completed" : "cancelled",
          step: approved ? "complete" : "declined",
        });
      }
      return text(`${approved ? "Approved" : "Declined"} report ${runId}.`, {
        runId,
        approved,
      });
    },
  );

  tool(
    "list_reports",
    {
      title: "List reports",
      description: "List recent sales reports for this company.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    1,
    async ({ limit }) => {
      const reports = await listReports(env, identity.companyId, limit ?? 20);
      return text(`Returned ${reports.length} reports.`, { reports }, "report");
    },
  );
}

export function registerTaskHandlers(
  mcp: McpServer,
  env: AppEnv,
  identity: Identity,
): void {
  mcp.server.setRequestHandler(
    "tasks/get",
    { params: z.object({ taskId: z.string() }) },
    async (params) => {
      const record = await getReport(env, identity.companyId, params.taskId);
      if (!record) {
        throw new ProtocolError(INVALID_PARAMS, "Task not found");
      }
      return taskResultPayload(record);
    },
  );

  mcp.server.setRequestHandler(
    "tasks/update",
    {
      params: z.object({
        taskId: z.string(),
        inputResponses: z.record(z.string(), z.unknown()).default({}),
      }),
    },
    async (params) => {
      const record = await getReport(env, identity.companyId, params.taskId);
      if (!record) {
        throw new ProtocolError(INVALID_PARAMS, "Task not found");
      }
      if (record.userId !== identity.userId) {
        throw new ProtocolError(INVALID_PARAMS, "Task not found");
      }
      const approved = approvalAnswer(params.inputResponses);
      if (approved === undefined) {
        throw new ProtocolError(INVALID_PARAMS, "No usable approval response");
      }
      if (env.REPORTS) {
        const instance = await env.REPORTS.get(record.runId);
        await instance.sendEvent({
          type: "manager-approval",
          payload: { approved, approvedBy: identity.userId },
        });
      } else {
        await updateReport(env, record.runId, {
          status: approved ? "completed" : "cancelled",
          step: approved ? "complete" : "declined",
        });
      }
      return { resultType: "complete" };
    },
  );

  mcp.server.setRequestHandler(
    "tasks/cancel",
    { params: z.object({ taskId: z.string() }) },
    async (params) => {
      const record = await getReport(env, identity.companyId, params.taskId);
      if (!record) {
        throw new ProtocolError(INVALID_PARAMS, "Task not found");
      }
      await updateReport(env, record.runId, { status: "cancelled", step: "cancelled" });
      if (env.REPORTS) {
        try {
          const instance = await env.REPORTS.get(record.runId);
          await instance.terminate();
        } catch {
          // The workflow may already be terminal.
        }
      }
      const updated = await getReport(env, identity.companyId, record.runId);
      return taskResultPayload(updated ?? record);
    },
  );
}

export function approvalAnswer(
  responses: Record<string, unknown>,
): boolean | undefined {
  for (const value of Object.values(responses)) {
    if (!value || typeof value !== "object") continue;
    const item = value as Record<string, unknown>;
    const content = item.content as Record<string, unknown> | undefined;
    const action = item.action;
    if (
      content?.approve === true ||
      item.approve === true ||
      (action === "accept" && content?.approve !== false)
    ) {
      return true;
    }
    if (
      content?.approve === false ||
      item.approve === false ||
      action === "decline" ||
      action === "cancel"
    ) {
      return false;
    }
  }
  return undefined;
}
