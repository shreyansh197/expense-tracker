-- ══════════════════════════════════════════════════════════════
-- 017 — workspace_settings.monthly_budgets
-- ══════════════════════════════════════════════════════════════
--
-- schema.prisma declares WorkspaceSettings.monthlyBudgets, but no migration
-- file created the column. Until now it existed only because
-- src/lib/server/ensureSyncColumns.ts adds it at request time (its comment
-- calls it "Migration 008", which in this folder is the encryption key).
-- A database built from these files alone was missing it until the first
-- sync request ran DDL.
--
-- Same definition ensureSyncColumns uses, and idempotent, so it is safe on a
-- database where the runtime path already added it (production, most likely).
--
-- Reversibility
-- ─────────────
-- To roll back (only if no code reads the column):
--   ALTER TABLE workspace_settings DROP COLUMN IF EXISTS monthly_budgets;
-- ══════════════════════════════════════════════════════════════

ALTER TABLE workspace_settings
  ADD COLUMN IF NOT EXISTS monthly_budgets JSONB NOT NULL DEFAULT '{}'::jsonb;
