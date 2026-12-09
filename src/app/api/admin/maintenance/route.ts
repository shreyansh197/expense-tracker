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

  return NextResponse.json({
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
