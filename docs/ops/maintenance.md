# Daily maintenance — Operations Runbook

`POST /api/admin/maintenance` does the database housekeeping nothing else does.
Today that is one job: deleting sync idempotency keys older than **90 days**
from `processed_idempotency_keys`.

## Why it exists

Every synced change writes one row to `processed_idempotency_keys`, so a replayed
request (a lost acknowledgement, a retry) is applied once. Migration 014 planned
a "future TTL sweep" and an index for it; the sweep was never written, so the
table only grew. In production (December 2026) it held ~20,800 rows for 5 users —
roughly 4,000 per user — and it grows with every edit.

Why 90 days, not 30: the server applies upserts without a version check. If a
key is purged and a device later replays a change it had already delivered (its
ack was lost) after a long offline gap, the change is applied again and could
overwrite a newer edit from another device. Creates are upserts by client id, so
a replay never duplicates a record; 90 days makes the overwrite case very unlikely.

## One-time setup in production

1. Supabase → SQL Editor (production project) — create the index migration 014
   defines, which production is missing:

   ```sql
   CREATE INDEX IF NOT EXISTS processed_idempotency_keys_processed_at_idx
     ON processed_idempotency_keys (processed_at);
   ```

2. Add a **daily** job next to the existing every-minute push job
   (cron-job.org or similar — see [push.md](push.md)):

   - URL: `https://<production-host>/api/admin/maintenance`
   - Method: `POST`
   - Schedule: once a day at a quiet hour, e.g. `30 3 * * *` (UTC)
   - Header: `Authorization: Bearer <CRON_SECRET>` — the same secret the push
     job uses (`X-Cron-Secret: <CRON_SECRET>` also works).

3. Trigger it once by hand and expect `200` with:

   ```json
   { "idempotencyKeys": { "deleted": 0, "batches": 1, "retentionDays": 90, "cutoff": "…", "more": false }, "ms": 12 }
   ```

   `deleted` stays 0 until keys are older than 90 days.

## Behaviour

- Deletes in batches of 5,000, at most 40 batches (200,000 rows) per run, so a
  backlog never becomes one long transaction on a table every sync touches.
  `"more": true` means the cap was hit; the next run continues.
- `401` without the secret, `429` past 6 calls a minute, `500` with the counts
  so far if the database errors.
- Whitelisted in `src/proxy.ts` (like `/api/push/send`) so the secret-bearing
  request bypasses the JWT gate; the route checks the secret itself.

## Checking the schema

`docs/ops/verify-production-schema.sql` is a read-only check of every table,
column, index, RLS flag and type the migrations and `schema.prisma` define. Run
it in the production SQL editor; `missing` should be 0 on every row.
