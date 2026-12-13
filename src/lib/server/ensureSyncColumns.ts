import { prisma } from "./prisma";

/**
 * Idempotent migration: add any columns the Prisma schema expects
 * but that may be missing from the live database.
 *
 * Uses `ADD COLUMN IF NOT EXISTS` so it's safe to run on every cold start.
 * Runs once per process lifetime (cached via _ran flag).
 */

let _ran = false;

/**
 * The last thing this file adds. If it is there, everything before it is
 * too, and the DDL below is skipped. That matters under load: even
 * `ADD COLUMN IF NOT EXISTS` and `ENABLE ROW LEVEL SECURITY` take an
 * ACCESS EXCLUSIVE lock on the table, and every cold start of every
 * function instance used to take one on users, expenses and
 * workspace_settings — the hottest tables there are — so a burst of new
 * instances queued live traffic behind their own schema checks.
 */
async function schemaIsCurrent(): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<{ ok: number }[]>(
    `SELECT 1 AS ok FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relname = 'session_rotations' AND n.nspname = current_schema() AND c.relrowsecurity
      LIMIT 1`,
  );
  return rows.length > 0;
}

export async function ensureSyncColumns(): Promise<void> {
  if (_ran) return;
  _ran = true;

  try {
    if (await schemaIsCurrent()) return;
    // All statements use IF NOT EXISTS — safe to run repeatedly
    await prisma.$executeRawUnsafe(`
      -- Migration 003: Google OAuth
      ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_indexes WHERE indexname = 'users_google_id_key'
        ) THEN
          CREATE UNIQUE INDEX users_google_id_key ON users (google_id);
        END IF;
      END $$;

      -- Migration 005: Device client_id
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS client_id VARCHAR(64);

      -- Migration 006: New settings columns
      ALTER TABLE workspace_settings
        ADD COLUMN IF NOT EXISTS multi_currency_enabled BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS dashboard_layout JSONB,
        ADD COLUMN IF NOT EXISTS dismissed_recurring_suggestions JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS auto_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

      -- Migration 007: Expense currency column
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS currency VARCHAR(3);

      -- Migration 008: Monthly budgets
      ALTER TABLE workspace_settings
        ADD COLUMN IF NOT EXISTS monthly_budgets JSONB NOT NULL DEFAULT '{}'::jsonb;

      -- Migration 009: Idempotency key tracking
      CREATE TABLE IF NOT EXISTS processed_idempotency_keys (
        idempotency_key VARCHAR(64) NOT NULL,
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (workspace_id, idempotency_key)
      );

      -- Migration 014: Replay support — remember the entity id so a repeated
      -- commit returns the ORIGINAL entity id (identical response body).
      ALTER TABLE processed_idempotency_keys
        ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64);
      CREATE UNIQUE INDEX IF NOT EXISTS processed_idempotency_keys_workspace_key_uidx
        ON processed_idempotency_keys (workspace_id, idempotency_key);

      -- Migration 010: Widen recovery_codes column for SHA-256 hashes
      ALTER TABLE users ALTER COLUMN recovery_codes TYPE VARCHAR(64)[];

      -- Migration 016: Spending challenges — persist across sync pulls
      ALTER TABLE workspace_settings
        ADD COLUMN IF NOT EXISTS active_challenges JSONB NOT NULL DEFAULT '[]'::jsonb;

      -- Migration 018: Wishlist and the had-to / chose-to split
      ALTER TABLE workspace_settings
        ADD COLUMN IF NOT EXISTS wishlist JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS essential_categories JSONB;

      -- A table made here, outside the migrations, must not be readable
      -- through Supabase's public REST API: row-level security on, no policies.
      ALTER TABLE processed_idempotency_keys ENABLE ROW LEVEL SECURITY;

      -- Migration 019: refresh-token rotation history, for reuse detection
      -- (see /api/auth/refresh). Last on purpose: schemaIsCurrent() looks for it.
      CREATE TABLE IF NOT EXISTS session_rotations (
        prev_hash   VARCHAR(128) PRIMARY KEY,
        session_id  UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        rotated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS session_rotations_rotated_at_idx ON session_rotations (rotated_at);
      ALTER TABLE session_rotations ENABLE ROW LEVEL SECURITY;
    `);
    console.log("[ensureSyncColumns] Schema migration check complete");
  } catch (err) {
    // Log but don't crash — the queries may still work if columns already exist
    console.error("[ensureSyncColumns] Migration failed (non-fatal):", err);
    // Reset so we retry on next request
    _ran = false;
  }
}
