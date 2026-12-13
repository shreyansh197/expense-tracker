-- 019: Refresh-token rotation history.
--
-- Each refresh replaces a session's token hash. Without remembering the hash
-- it replaced, a stolen-and-replayed old token looked exactly like garbage, so
-- the reuse detection in /api/auth/refresh could never fire. One row per
-- rotation, kept 35 days (the refresh cookie lives 30), purged by
-- /api/admin/maintenance.
--
-- ensureSyncColumns() creates the same table at cold start; applying this by
-- hand first is optional but avoids that one-time DDL on a live database.

CREATE TABLE IF NOT EXISTS session_rotations (
  prev_hash   VARCHAR(128) PRIMARY KEY,
  session_id  UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  rotated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_rotations_rotated_at_idx ON session_rotations (rotated_at);

-- Never readable through Supabase's REST API: RLS on, no policies.
ALTER TABLE session_rotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE processed_idempotency_keys ENABLE ROW LEVEL SECURITY;
