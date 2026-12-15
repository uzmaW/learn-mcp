CREATE TABLE IF NOT EXISTS clients (
  client_id TEXT PRIMARY KEY,
  client_secret_hash TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,
  scope TEXT NOT NULL,
  grant_types TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS authorization_codes (
  code TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  refresh_token TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jwk (
  kid TEXT PRIMARY KEY,
  private_jwk TEXT NOT NULL,
  public_jwk TEXT NOT NULL
);

INSERT OR IGNORE INTO clients (client_id, client_secret_hash, redirect_uris, scope, grant_types)
VALUES (
  'stockroom-cli',
  '4bfc30c357dae5519d02e17abdf20bfa56ad4b5021cc0069c0a5a40925a86350',
  'http://127.0.0.1:8840/callback',
  'mcp:tools mcp:ui',
  'authorization_code client_credentials refresh_token'
);

INSERT OR IGNORE INTO clients (client_id, client_secret_hash, redirect_uris, scope, grant_types)
VALUES (
  'stockroom-dashboard',
  'c5759d2b2d044217f9427fc1c8e42b7bac0998c8e9be134cea948569a46ded5c',
  'http://127.0.0.1:8830/oauth/callback',
  'mcp:tools mcp:ui',
  'authorization_code refresh_token'
);
