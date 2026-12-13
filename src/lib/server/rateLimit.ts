/**
 * Sliding-window rate limiter with two backends:
 *   1. PostgreSQL (preferred) — safe for multi-instance deployments.
 *   2. In-memory Map (development fallback); production fails closed on DB errors.
 *
 * The DB backend uses an UPSERT on the `rate_limits` table created by
 * migration 013_rate_limit_table.sql.
 */
import { prisma } from "@/lib/server/prisma";

// ── In-memory fallback ─────────────────────────────────────────────────────────

interface Window {
  count: number;
  resetAt: number;
}

const store = new Map<string, Window>();

/** Hard cap so a flood of unique keys cannot grow the fallback store without bound. */
const MAX_STORE_ENTRIES = 10_000;

const CLEANUP_INTERVAL = 5 * 60 * 1000;
let lastCleanup = Date.now();
let earliestReset = Infinity;

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL && now < earliestReset) return;
  lastCleanup = now;
  earliestReset = Infinity;
  for (const [key, win] of store) {
    if (now > win.resetAt) store.delete(key);
    else earliestReset = Math.min(earliestReset, win.resetAt);
  }
}

function inMemoryRateLimit(
  key: string,
  max: number,
  windowMs: number,
): { ok: true } | { ok: false; retryAfter: number } {
  cleanup();
  const now = Date.now();
  const win = store.get(key);

  if (!win || now > win.resetAt) {
    if (!win && store.size >= MAX_STORE_ENTRIES) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((earliestReset - now) / 1000)) };
    }
    store.set(key, { count: 1, resetAt: now + windowMs });
    earliestReset = Math.min(earliestReset, now + windowMs);
    return { ok: true };
  }

  if (win.count < max) {
    win.count++;
    return { ok: true };
  }

  return { ok: false, retryAfter: Math.ceil((win.resetAt - now) / 1000) };
}

// ── DB backend ─────────────────────────────────────────────────────────────────

// The `rate_limits` table only exists as a raw-SQL migration (013_rate_limit_table.sql)
// which is never applied by `prisma db push` (no matching schema.prisma model) or by any
// migration runner. Without this, every request paid for a failing DB round-trip before
// falling back to in-memory — ensure the table exists here instead, once per process
// lifetime, mirroring the pattern in ensureSyncColumns.ts.
let tableReady: Promise<void> | null = null;

function ensureRateLimitTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      // Already there, with row-level security: skip the DDL (and its
      // ACCESS EXCLUSIVE lock on the one table every request writes to).
      const ready = await prisma.$queryRawUnsafe<{ ok: number }[]>(
        `SELECT 1 AS ok FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relname = 'rate_limits' AND n.nspname = current_schema() AND c.relrowsecurity LIMIT 1`,
      );
      if (ready.length > 0) return;
      await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        "key"      VARCHAR(255) NOT NULL,
        "count"    INTEGER      NOT NULL DEFAULT 1,
        "reset_at" TIMESTAMPTZ  NOT NULL,
        PRIMARY KEY ("key")
      )
      `);
      await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS rate_limits_reset_at_idx ON rate_limits ("reset_at")');
      await prisma.$executeRawUnsafe("ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY");
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

async function dbRateLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  await ensureRateLimitTable();

  const now = new Date();
  const resetAt = new Date(Date.now() + windowMs);

  type Row = { count: number; reset_at: Date };

  // UPSERT: if row doesn't exist or window has expired, reset; otherwise increment
  const rows = await prisma.$queryRaw<Row[]>`
    INSERT INTO rate_limits ("key", "count", "reset_at")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE
      SET
        "count"    = CASE WHEN rate_limits.reset_at < ${now} THEN 1        ELSE rate_limits.count + 1 END,
        "reset_at" = CASE WHEN rate_limits.reset_at < ${now} THEN ${resetAt} ELSE rate_limits.reset_at END
    RETURNING "count", "reset_at"
  `;

  const row = rows[0];
  if (!row) throw new Error("Rate-limit query returned no row");

  if (row.count <= max) return { ok: true };

  const retryAfter = Math.ceil((row.reset_at.getTime() - Date.now()) / 1000);
  return { ok: false, retryAfter: Math.max(retryAfter, 1) };
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Check and consume a rate limit token.
 * Uses PostgreSQL; only non-production environments may fall back to memory.
 * @returns `{ ok: true }` if allowed, `{ ok: false, retryAfter }` if blocked.
 */
let fallbackWarned = false;

export async function rateLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  try {
    const result = await dbRateLimit(key, max, windowMs);
    fallbackWarned = false;
    return result;
  } catch {
    if (!fallbackWarned) {
      console.warn("[rate-limit] Database backend unavailable; production requests are blocked until it recovers.");
      fallbackWarned = true;
    }
    if (process.env.NODE_ENV === "production") return { ok: false, retryAfter: 60 };
    return inMemoryRateLimit(key, max, windowMs);
  }
}
