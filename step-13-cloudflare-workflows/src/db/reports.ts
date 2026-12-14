import type { AppEnv, ReportRecord, SalesSummary } from "../types";

export async function createReport(
  env: AppEnv,
  runId: string,
  companyId: string,
  userId: string,
): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO reports (id, company_id, user_id, status, step, summary_json, error, created_at, updated_at)
     VALUES (?, ?, ?, 'working', 'created', NULL, NULL, ?, ?)`,
  )
    .bind(runId, companyId, userId, now, now)
    .run();
}

export async function updateReport(
  env: AppEnv,
  runId: string,
  update: {
    status?: ReportRecord["status"];
    step?: string | null;
    summary?: SalesSummary | null;
    error?: string | null;
  },
): Promise<void> {
  const current = await getReportById(env, runId);
  if (!current) return;
  await env.DB.prepare(
    `UPDATE reports SET status = ?, step = ?, summary_json = ?, error = ?, updated_at = ? WHERE id = ?`,
  )
    .bind(
      update.status ?? current.status,
      update.step === undefined ? current.step : update.step,
      update.summary === undefined
        ? current.summary
          ? JSON.stringify(current.summary)
          : null
        : update.summary
          ? JSON.stringify(update.summary)
          : null,
      update.error === undefined ? current.error : update.error,
      new Date().toISOString(),
      runId,
    )
    .run();
}

async function getReportById(
  env: AppEnv,
  runId: string,
): Promise<ReportRecord | null> {
  const row = await env.DB.prepare(
    "SELECT id, company_id, user_id, status, step, summary_json, error, created_at, updated_at FROM reports WHERE id = ?",
  )
    .bind(runId)
    .first<{
      id: string;
      company_id: string;
      user_id: string;
      status: ReportRecord["status"];
      step: string | null;
      summary_json: string | null;
      error: string | null;
      created_at: string;
      updated_at: string;
    }>();
  if (!row) return null;
  return {
    runId: row.id,
    companyId: row.company_id,
    userId: row.user_id,
    status: row.status,
    step: row.step,
    summary: row.summary_json ? (JSON.parse(row.summary_json) as SalesSummary) : null,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getReport(
  env: AppEnv,
  companyId: string,
  runId: string,
): Promise<ReportRecord | null> {
  const row = await env.DB.prepare(
    "SELECT id, company_id, user_id, status, step, summary_json, error, created_at, updated_at FROM reports WHERE id = ? AND company_id = ?",
  )
    .bind(runId, companyId)
    .first<{
      id: string;
      company_id: string;
      user_id: string;
      status: ReportRecord["status"];
      step: string | null;
      summary_json: string | null;
      error: string | null;
      created_at: string;
      updated_at: string;
    }>();
  if (!row) return null;
  return {
    runId: row.id,
    companyId: row.company_id,
    userId: row.user_id,
    status: row.status,
    step: row.step,
    summary: row.summary_json ? (JSON.parse(row.summary_json) as SalesSummary) : null,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listReports(
  env: AppEnv,
  companyId: string,
  limit = 20,
): Promise<ReportRecord[]> {
  const rows = await env.DB.prepare(
    "SELECT id, company_id, user_id, status, step, summary_json, error, created_at, updated_at FROM reports WHERE company_id = ? ORDER BY created_at DESC LIMIT ?",
  )
    .bind(companyId, limit)
    .all<{
      id: string;
      company_id: string;
      user_id: string;
      status: ReportRecord["status"];
      step: string | null;
      summary_json: string | null;
      error: string | null;
      created_at: string;
      updated_at: string;
    }>();
  return rows.results.map((row) => ({
    runId: row.id,
    companyId: row.company_id,
    userId: row.user_id,
    status: row.status,
    step: row.step,
    summary: row.summary_json ? (JSON.parse(row.summary_json) as SalesSummary) : null,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}
