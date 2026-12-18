/**
 * Push Dispatcher — server-scheduled Web Push with retry + dead-letter.
 *
 * Sprint 3.1 (M3). Powers the per-minute `/api/push/send` cron. Every
 * scheduled notification is materialised as a `push_deliveries` row and driven
 * through a deterministic lifecycle:
 *
 *   pending ──send ok──▶ sent
 *      │
 *      └──transient fail──▶ failed (retry after backoff) ──exhausted──▶ dead
 *
 * Backoff schedule (T-3.1.3): 30s → 5min → 30min → dead, each delay perturbed
 * by ±20% jitter to avoid thundering-herd retries. A delivery is dead once it
 * has failed `PUSH_MAX_ATTEMPTS` (4) times.
 *
 * Stale endpoints (HTTP 404/410 from the push service, T-3.1.5) are pruned
 * from `push_subscriptions` — cascading their deliveries — and recorded via an
 * audit entry. No PII or monetary values are ever logged: only status codes
 * and short failure messages land in `last_error`.
 */
import webpush from "web-push";
import { prisma } from "./prisma";
import { audit } from "./audit";
import { isAllowedPushEndpoint } from "./pushEndpoint";

// ── Backoff configuration ──────────────────────────────────────────────────

/** Delay (ms) before each retry: attempt 1→30s, 2→5min, 3→30min. */
export const PUSH_BACKOFF_SCHEDULE_MS = [30_000, 5 * 60_000, 30 * 60_000] as const;

/** Total delivery attempts before a delivery is dead-lettered (schedule + 1). */
export const PUSH_MAX_ATTEMPTS = PUSH_BACKOFF_SCHEDULE_MS.length + 1;

/** Jitter magnitude applied to each backoff delay (±20%). */
export const PUSH_JITTER_RATIO = 0.2;

/** Max deliveries processed per dispatch tick — bounds a single cron run. */
export const PUSH_DISPATCH_LIMIT = 500;

/** Max deliveries one workspace may take in a single tick, so one tenant cannot starve the rest. */
export const PUSH_PER_WORKSPACE_LIMIT = 50;

/** Deliveries sent in parallel within a tick. */
export const PUSH_SEND_CONCURRENCY = 10;

/**
 * Apply symmetric ±`PUSH_JITTER_RATIO` jitter to a base delay.
 * Result is clamped to `[baseMs * (1 - ratio), baseMs * (1 + ratio)]` and never
 * negative. `rng` is injectable for deterministic tests.
 */
export function jitteredDelay(baseMs: number, rng: () => number = Math.random): number {
  const spread = baseMs * PUSH_JITTER_RATIO;
  const offset = (rng() * 2 - 1) * spread; // rng∈[0,1) → offset∈[-spread, +spread)
  return Math.max(0, Math.round(baseMs + offset));
}

/**
 * Delay (ms) before the next attempt given the number of attempts already made,
 * or `null` when the delivery has exhausted its budget and must be dead-lettered.
 *
 * @param attempts Attempts already performed (1 = first attempt just failed).
 */
export function nextBackoffMs(attempts: number, rng: () => number = Math.random): number | null {
  if (attempts >= PUSH_MAX_ATTEMPTS) return null;
  const base = PUSH_BACKOFF_SCHEDULE_MS[attempts - 1];
  if (base === undefined) return null;
  return jitteredDelay(base, rng);
}

// ── Delivery / send plumbing ───────────────────────────────────────────────

export interface WebPushKeys {
  p256dh: string;
  auth: string;
}

export interface WebPushTarget {
  endpoint: string;
  keys: WebPushKeys;
}

/** Injectable sender so tests can drive success/failure without the network. */
export type PushSender = (target: WebPushTarget, payload: string) => Promise<unknown>;

/** Minimal Prisma surface the dispatcher relies on (keeps tests hermetic). */
export interface PushDispatcherDb {
  pushDelivery: {
    createMany: (args: { data: unknown[] }) => Promise<unknown>;
    findMany: (args: unknown) => Promise<PushDeliveryRow[]>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
  pushSubscription: {
    findMany: (args: unknown) => Promise<PushSubscriptionRow[]>;
    deleteMany: (args: { where: { id: string } }) => Promise<unknown>;
  };
}

export interface PushDeliveryRow {
  id: string;
  subscriptionId: string;
  attempts: number;
  payload: string;
}

export interface PushSubscriptionRow {
  id: string;
  userId: string;
  workspaceId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface EnqueueItem {
  subscriptionId: string;
  payload: string;
  scheduledFor?: Date;
}

export interface DispatchResult {
  sent: number;
  failed: number;
  dead: number;
}

const defaultSender: PushSender = (target, payload) =>
  webpush.sendNotification(
    { endpoint: target.endpoint, keys: target.keys },
    payload,
    // A push service that hangs must not stall the whole dispatch run; a
    // timeout is retried on the usual backoff like any other failure.
    { TTL: 3600, timeout: 10_000 },
  );

function statusCodeOf(err: unknown): number | undefined {
  return (err as { statusCode?: number } | null)?.statusCode;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 500);
  return String(err).slice(0, 500);
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Materialise scheduled notifications as `pending` delivery rows due `now`
 * (or at `scheduledFor`). Returns the number of rows enqueued.
 */
export async function enqueueDeliveries(
  items: EnqueueItem[],
  db: PushDispatcherDb = prisma as unknown as PushDispatcherDb,
  now: Date = new Date(),
): Promise<number> {
  if (items.length === 0) return 0;
  await db.pushDelivery.createMany({
    data: items.map((item) => ({
      subscriptionId: item.subscriptionId,
      payload: item.payload,
      scheduledFor: item.scheduledFor ?? now,
      status: "pending",
      attempts: 0,
    })),
  });
  return items.length;
}

/**
 * Remove a stale push subscription (its deliveries cascade) and record an
 * audit entry. Never throws on the audit path so a dispatch tick always
 * completes.
 */
export async function pruneStaleSubscription(
  sub: PushSubscriptionRow,
  reason: string,
  db: PushDispatcherDb = prisma as unknown as PushDispatcherDb,
): Promise<void> {
  await db.pushSubscription.deleteMany({ where: { id: sub.id } });
  try {
    await audit({
      userId: sub.userId,
      entityType: "push_subscription",
      entityId: sub.id,
      action: "push.subscription_pruned",
      meta: { workspaceId: sub.workspaceId, reason },
    });
  } catch {
    // Audit is best-effort; a logging failure must not abort delivery.
  }
}

/**
 * Send every delivery that is due (`pending`/`failed` with `scheduledFor <= now`)
 * and advance each row's lifecycle. Returns per-batch counters.
 */
export async function dispatchDueDeliveries(
  options: {
    db?: PushDispatcherDb;
    send?: PushSender;
    now?: Date;
    rng?: () => number;
    limit?: number;
    perWorkspaceLimit?: number;
    concurrency?: number;
  } = {},
): Promise<DispatchResult> {
  const db = options.db ?? (prisma as unknown as PushDispatcherDb);
  const send = options.send ?? defaultSender;
  const now = options.now ?? new Date();
  const rng = options.rng ?? Math.random;
  const limit = options.limit ?? PUSH_DISPATCH_LIMIT;
  const perWorkspaceLimit = options.perWorkspaceLimit ?? PUSH_PER_WORKSPACE_LIMIT;
  const concurrency = Math.max(1, options.concurrency ?? PUSH_SEND_CONCURRENCY);

  const candidates = await db.pushDelivery.findMany({
    where: { status: { in: ["pending", "failed"] }, scheduledFor: { lte: now } },
    orderBy: { scheduledFor: "asc" },
    take: limit,
  });

  const result: DispatchResult = { sent: 0, failed: 0, dead: 0 };
  if (candidates.length === 0) return result;

  const subIds = [...new Set(candidates.map((d) => d.subscriptionId))];
  const subs = await db.pushSubscription.findMany({ where: { id: { in: subIds } } });
  const subById = new Map(subs.map((s) => [s.id, s]));

  // Fair share: at most `perWorkspaceLimit` deliveries per workspace this tick;
  // the rest stay pending/failed and go out on a later tick.
  const perWorkspace = new Map<string, number>();
  const due = candidates.filter((d) => {
    const wid = subById.get(d.subscriptionId)?.workspaceId;
    if (!wid) return true; // orphaned rows are dead-lettered below
    const n = perWorkspace.get(wid) ?? 0;
    if (n >= perWorkspaceLimit) return false;
    perWorkspace.set(wid, n + 1);
    return true;
  });
  const staleSubs = new Map<string, { sub: PushSubscriptionRow; reason: string }>();

  const processDelivery = async (delivery: PushDeliveryRow): Promise<void> => {
    const sub = subById.get(delivery.subscriptionId);
    if (!sub) {
      await db.pushDelivery.update({
        where: { id: delivery.id },
        data: { status: "dead", attempts: delivery.attempts + 1, lastError: "subscription_removed" },
      });
      result.dead++;
      return;
    }

    // Subscriptions stored before the endpoint allow-list existed (or inserted
    // by other means) must never be contacted — they could target internal hosts.
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      staleSubs.set(sub.id, { sub, reason: "endpoint_not_allowed" });
      await db.pushDelivery.update({
        where: { id: delivery.id },
        data: { status: "dead", attempts: delivery.attempts + 1, lastError: "endpoint_not_allowed" },
      });
      result.dead++;
      return;
    }

    const attempts = delivery.attempts + 1;
    try {
      await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, delivery.payload);
      await db.pushDelivery.update({
        where: { id: delivery.id },
        data: { status: "sent", attempts, lastError: null },
      });
      result.sent++;
    } catch (err) {
      const code = statusCodeOf(err);
      if (code === 404 || code === 410) {
        // Stale endpoint: dead-letter this delivery and schedule a prune.
        staleSubs.set(sub.id, { sub, reason: `stale_endpoint_${code}` });
        await db.pushDelivery.update({
          where: { id: delivery.id },
          data: { status: "dead", attempts, lastError: `stale:${code}` },
        });
        result.dead++;
        return;
      }

      const backoff = nextBackoffMs(attempts, rng);
      if (backoff === null) {
        await db.pushDelivery.update({
          where: { id: delivery.id },
          data: { status: "dead", attempts, lastError: errorMessage(err) },
        });
        result.dead++;
      } else {
        await db.pushDelivery.update({
          where: { id: delivery.id },
          data: {
            status: "failed",
            attempts,
            lastError: errorMessage(err),
            scheduledFor: new Date(now.getTime() + backoff),
          },
        });
        result.failed++;
      }
    }
  };

  // Bounded-concurrency pool: a slow push service cannot serialise the whole run.
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, due.length) }, async () => {
    while (next < due.length) {
      const delivery = due[next++];
      await processDelivery(delivery);
    }
  });
  await Promise.all(workers);

  for (const { sub, reason } of staleSubs.values()) {
    await pruneStaleSubscription(sub, reason, db);
  }

  return result;
}
