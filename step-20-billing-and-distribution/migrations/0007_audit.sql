-- Audit trail for every tool call.
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_type TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS audit_company_created_idx ON audit_log (company_id, created_at DESC);
