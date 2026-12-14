-- Company events, used by the Events extension and the fallback event feed.
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS events_dedupe_idx ON events (company_id, dedupe_key);
CREATE INDEX IF NOT EXISTS events_company_created_idx ON events (company_id, created_at DESC);
