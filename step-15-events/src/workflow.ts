import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

import { updateReport } from "./db/reports";
import { getSalesSummary, getSettings } from "./db/sales";
import type { AppEnv, ReportParams, SalesSummary } from "./types";

export interface ApprovalPayload {
  approved: boolean;
  approvedBy: string;
  note?: string;
}

export class SalesReportWorkflow extends WorkflowEntrypoint<
  AppEnv,
  ReportParams
> {
  async run(
    event: WorkflowEvent<ReportParams>,
    step: WorkflowStep,
  ): Promise<SalesSummary> {
    const { runId, companyId, userId, role, year, months } = event.payload;

    try {
      const summary = await step.do("load-sales", async () =>
        getSalesSummary(this.env, companyId, year, months),
      );
      const settings = await step.do("load-settings", async () =>
        getSettings(this.env, companyId),
      );

      if (role !== "owner" && role !== "admin") {
        await updateReport(this.env, runId, {
          status: "completed",
          step: "complete",
          summary: {
            ...summary,
            targetCents: settings.salesTargetCents,
            hitTarget: summary.totalCents >= settings.salesTargetCents,
          },
        });
        return {
          ...summary,
          targetCents: settings.salesTargetCents,
          hitTarget: summary.totalCents >= settings.salesTargetCents,
        };
      }

      await step.do("request-approval", async () => {
        await updateReport(this.env, runId, {
          status: "input_required",
          step: "awaiting_manager_approval",
        });
      });

      const approval = await step.waitForEvent<ApprovalPayload>("manager-approval", {
        type: "manager-approval",
        timeout: "24 hours",
      });
      if (!approval.payload.approved) {
        await step.do("record-declined", async () => {
          await updateReport(this.env, runId, {
            status: "cancelled",
            step: "declined",
            error: "The report was declined.",
          });
        });
        return summary;
      }

      const report = await step.do("finalize-report", async () => {
        const final = {
          ...summary,
          targetCents: settings.salesTargetCents,
          hitTarget: summary.totalCents >= settings.salesTargetCents,
          approvedBy: approval.payload.approvedBy,
        };
        await updateReport(this.env, runId, {
          status: "completed",
          step: "complete",
          summary: final,
        });
        return final;
      });

      return report;
    } catch (error) {
      await step.do("record-failure", async () => {
        await updateReport(this.env, runId, {
          status: "failed",
          step: "failed",
          error: error instanceof Error ? error.message : "The report failed.",
        });
      });
      throw error;
    }
  }
}
