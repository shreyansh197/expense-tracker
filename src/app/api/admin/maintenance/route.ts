import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { rateLimit } from "@/lib/server/rateLimit";
import { getClientIp } from "@/lib/server/guards";
import { hasValidCronSecret } from "@/lib/server/secrets";

/**
 * POST /api/admin/maintenance
 *
 * Daily housekeeping, called by the external scheduler (see
 * docs/ops/maintenance.md). Today it does one job: purge sync idempotency keys
 * older than the retention window — the "future TTL sweep" migration 014
 * planned for `processed_idempotency_keys`, which otherwise grows by one row
 * per synced change, forever.
 *
 * Retention is 90 days, not the 30 the migration comment suggests. The server
 * applies upserts without a version check, so if a key is purged and a device
 * then replays a change it already delivered (the ack was lost) after a long
 * offline gap, that change is applied again and could overwrite a newer edit
 * from another device. 90 days makes that window very unlikely; creates are
 * upserts by client id, so a replay can never duplicate a record.
 *
 * Deletes in bounded batches so a large backlog never becomes one long
 * transaction holding locks on a table every sync write touches.
 *
 * Auth: the shared CRON_SECRET only (same as /api/push/send and
 * /api/admin/push/health). Rate-limited. Returns counts only.
 */
const RETENTION_DAYS = 90;
const BATCH_SIZE = 5_000;
const MAX_BATCHES = 40; // ≤ 200k rows per run; the next run continues

export async function POST(req: NextRequest) {
  if (!hasValidCronSecret(req.headers)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(`admin:maintenance:${getClientIp(req)}`, 6, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const started = Date.now();
  let deleted = 0;
  let batches = 0;
  try {
    while (batches < MAX_BATCHES) {
      const n = await prisma.$executeRaw`
        DELETE FROM processed_idempotency_keys
        WHERE ctid IN (
          SELECT ctid FROM processed_idempotency_keys
          WHERE processed_at < ${cutoff}
          LIMIT ${BATCH_SIZE}
        )`;
      batches++;
      deleted += n;
      if (n < BATCH_SIZE) break;
    }
  } catch (err) {
    console.error("[admin/maintenance] idempotency purge failed:", err);
    return NextResponse.json({ error: "Purge failed", deleted, batches }, { status: 500 });
  }

  // Two tables that only ever grew: one rate-limit row per key ever seen
  // (keys carry an IP hash, so they churn), and one row per token rotation.
  // Both are read by primary key, so size never slowed a lookup — it only
  // cost storage and vacuum time. Best-effort: a failure here is reported
  // but does not undo the purge above.
  const housekeeping: Record<string, number | string> = {};
  try {
    housekeeping.rateLimits = await prisma.$executeRaw`
      DELETE FROM rate_limits WHERE ctid IN (
        SELECT ctid FROM rate_limits WHERE reset_at < now() - interval '1 day' LIMIT 50000
      )`;
  } catch (err) {
    console.error("[admin/maintenance] rate-limit purge failed:", err);
    housekeeping.rateLimits = "failed";
  }
  try {
    housekeeping.sessionRotations = await prisma.$executeRaw`
      DELETE FROM session_rotations WHERE ctid IN (
        SELECT ctid FROM session_rotations WHERE rotated_at < now() - interval '35 days' LIMIT 50000
      )`;
  } catch (err) {
    console.error("[admin/maintenance] rotation purge failed:", err);
    housekeeping.sessionRotations = "failed";
  }

  // Rows that hold personal or financial detail and are of no use once old:
  // ended sign-in sessions, used or expired one-time tokens, and sent
  // notification texts (which can include amounts). The privacy page states
  // these periods. Best-effort, like the purges above.
  const purge = async (name: string, run: () => Promise<number>) => {
    try {
      housekeeping[name] = await run();
    } catch (err) {
      console.error(`[admin/maintenance] ${name} purge failed:`, err);
      housekeeping[name] = "failed";
    }
  };
  await purge("endedSessions", () => prisma.$executeRaw`
    DELETE FROM sessions WHERE ctid IN (
      SELECT ctid FROM sessions
      WHERE (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days')
         OR expires_at < now() - interval '30 days'
      LIMIT 50000
    )`);
  await purge("oneTimeTokens", () => prisma.$executeRaw`
    DELETE FROM verification_tokens WHERE ctid IN (
      SELECT ctid FROM verification_tokens
      WHERE used_at < now() - interval '1 day' OR expires_at < now() - interval '1 day'
      LIMIT 50000
    )`);
  await purge("pushMessages", () => prisma.$executeRaw`
    DELETE FROM push_deliveries WHERE ctid IN (
      SELECT ctid FROM push_deliveries WHERE created_at < now() - interval '45 days' LIMIT 50000
    )`);

  return NextResponse.json({
    housekeeping,
    idempotencyKeys: {
      deleted,
      batches,
      retentionDays: RETENTION_DAYS,
      cutoff: cutoff.toISOString(),
      more: batches === MAX_BATCHES, // backlog left for the next run
    },
    ms: Date.now() - started,
  });
}
