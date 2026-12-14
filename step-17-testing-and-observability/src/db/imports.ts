import type { AppEnv, ImportRow } from "../types";

export interface ImportRecord {
  importId: string;
  companyId: string;
  userId: string;
  status: "queued" | "processing" | "completed" | "failed";
  totalRows: number;
  doneRows: number;
  failedRows: number;
  createdAt: string;
  updatedAt: string;
  errors: Array<{ rowNumber: number; error: string }>;
}

export async function createImport(
  env: AppEnv,
  input: { companyId: string; userId: string; totalRows: number },
): Promise<string> {
  const importId = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO imports (id, company_id, user_id, status, total_rows, done_rows, failed_rows, created_at, updated_at)
     VALUES (?, ?, ?, 'queued', ?, 0, 0, ?, ?)`,
  )
    .bind(
      importId,
      input.companyId,
      input.userId,
      input.totalRows,
      now,
      now,
    )
    .run();
  return importId;
}

export async function updateImportProgress(
  env: AppEnv,
  importId: string,
  status: ImportRecord["status"],
): Promise<void> {
  await env.DB.prepare(
    "UPDATE imports SET status = ?, updated_at = ? WHERE id = ?",
  )
    .bind(status, new Date().toISOString(), importId)
    .run();
}

export async function finishImport(
  env: AppEnv,
  importId: string,
  status: ImportRecord["status"],
): Promise<void> {
  await updateImportProgress(env, importId, status);
}

export async function recordImportRow(
  env: AppEnv,
  importId: string,
  rowNumber: number,
  status: "done" | "failed",
  error?: string,
): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO import_rows (id, import_id, row_number, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), importId, rowNumber, status, error ?? null, now)
    .run();

  if (status === "done") {
    await env.DB.prepare(
      "UPDATE imports SET done_rows = done_rows + 1, updated_at = ? WHERE id = ?",
    )
      .bind(now, importId)
      .run();
  } else {
    await env.DB.prepare(
      "UPDATE imports SET failed_rows = failed_rows + 1, updated_at = ? WHERE id = ?",
    )
      .bind(now, importId)
      .run();
  }
}

export async function refreshImportProgress(env: AppEnv, importId: string): Promise<void> {
  const row = await env.DB.prepare(
    "SELECT total_rows, done_rows, failed_rows FROM imports WHERE id = ?",
  )
    .bind(importId)
    .first<{ total_rows: number; done_rows: number; failed_rows: number }>();
  if (!row) return;
  const finished = row.done_rows + row.failed_rows;
  if (finished >= row.total_rows) {
    await updateImportProgress(env, importId, "completed");
  } else if (finished > 0) {
    await updateImportProgress(env, importId, "processing");
  }
}

export async function getImport(
  env: AppEnv,
  companyId: string,
  importId: string,
): Promise<ImportRecord | null> {
  const row = await env.DB.prepare(
    "SELECT id, company_id, user_id, status, total_rows, done_rows, failed_rows, created_at, updated_at FROM imports WHERE id = ? AND company_id = ?",
  )
    .bind(importId, companyId)
    .first<{
      id: string;
      company_id: string;
      user_id: string;
      status: ImportRecord["status"];
      total_rows: number;
      done_rows: number;
      failed_rows: number;
      created_at: string;
      updated_at: string;
    }>();
  if (!row) return null;

  const errors = await env.DB.prepare(
    "SELECT row_number, error FROM import_rows WHERE import_id = ? AND status = 'failed' ORDER BY row_number LIMIT 10",
  )
    .bind(importId)
    .all<{ row_number: number; error: string }>();

  return {
    importId: row.id,
    companyId: row.company_id,
    userId: row.user_id,
    status: row.status,
    totalRows: row.total_rows,
    doneRows: row.done_rows,
    failedRows: row.failed_rows,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    errors: errors.results.map((error) => ({
      rowNumber: error.row_number,
      error: error.error,
    })),
  };
}

export function importRowFromMessage(row: {
  rowNumber: number;
  customer: string;
  totalCents: number;
  currency: string;
  note: string;
  createdAt: string;
  error?: string;
}): ImportRow {
  return row;
}
