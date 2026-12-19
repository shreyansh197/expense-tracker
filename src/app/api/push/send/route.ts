import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import { prisma } from "@/lib/server/prisma";
import { rateLimit } from "@/lib/server/rateLimit";
import { hasValidCronSecret } from "@/lib/server/secrets";
import { resolveVapidSubject } from "@/lib/server/vapid";
import { dispatchDueDeliveries, enqueueDeliveries, type EnqueueItem } from "@/lib/server/pushDispatcher";
import { convert, getFallbackRates } from "@/lib/fxFallback";
import {
  buildMonthPicture,
  composeBills,
  composeEvening,
  composeMorning,
  composeWeekly,
  monthKeyOf,
  pickBudgetAlert,
  pickWishAlert,
  withoutAmounts,
  type BudgetAlertId,
  type ComposedPush,
} from "@/lib/notificationDigest";
import { resolveMonthBudgetFor } from "@/lib/onboarding";
import type { Expense, RecurringExpense, WishItem } from "@/types";

/**
 * POST /api/push/send
 * Cron endpoint — runs every minute. Everything it says is computed from the
 * same month model the app draws (`@/lib/notificationDigest`), so a push never
 * disagrees with the screen it opens.
 *
 *  1. Evening reminder — at eveningReminderTime: today's total against the
 *                        even daily share, or a nudge when nothing is logged
 *  2. Weekly digest    — Sundays at eveningReminderTime, in place of the
 *                        reminder: this week vs last, and the month's pace
 *  3. Budget alerts    — evaluated at 12:00 local; over / heading over
 *                        (forecast) / 75% used, each at most once a month
 *  4. Smart nudge      — 09:00 local: the per-day figure that keeps the
 *                        month inside budget
 *  5. Bill reminders   — 09:00 local, for recurring payments due tomorrow
 *  6. Wish wait        — 10:00 local: "Still want the Camera?" the morning
 *                        a new wish's week is up, once per wish; the weekly
 *                        digest also says how far along the top one is
 *
 * Secured by CRON_SECRET header. Call every minute from cron-job.org.
 */

/** Old (pre-v2) budget tags, so an alert already sent this month isn't repeated. */
const LEGACY_BUDGET_TAGS: Record<string, BudgetAlertId> = { "75": "spent-75", "100": "over" };

/** The user's wall-clock time as a plain local Date, so calendar maths runs in their zone. */
function wallClock(now: Date, tz?: string): Date {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      timeZone: tz || "UTC",
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return new Date(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  } catch {
    return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes());
  }
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export async function POST(req: NextRequest) {
  // ── Auth ──────────────────────────────────────────────────────
  if (!hasValidCronSecret(req.headers)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Rate limit ────────────────────────────────────────────────
  // The scheduler ticks once per minute; allow a small burst for manual
  // re-runs / redeploys but block abusive floods of the secret-gated endpoint.
  const limited = await rateLimit("cron:push-send", 10, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  // ── Timestamp replay-attack prevention ───────────────────────
  // Optional: if caller sends X-Cron-Timestamp (Unix seconds), reject requests
  // older than 5 minutes to prevent stolen-token replay attacks.
  const tsHeader = req.headers.get("x-cron-timestamp");
  if (tsHeader) {
    const ts = parseInt(tsHeader, 10);
    const ageSeconds = Math.abs(Date.now() / 1000 - ts);
    if (isNaN(ts) || ageSeconds > 300) {
      return NextResponse.json({ error: "Request timestamp out of window" }, { status: 401 });
    }
    // Verify HMAC signature if CRON_SECRET_HMAC env var is set
    const hmacSecret = process.env.CRON_SECRET_HMAC;
    if (hmacSecret) {
      const sigHeader = req.headers.get("x-cron-signature");
      if (!sigHeader) {
        return NextResponse.json({ error: "Missing HMAC signature" }, { status: 401 });
      }
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(hmacSecret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify"],
      );
      const expected = new TextEncoder().encode(`${tsHeader}`);
      const sigBytes = Buffer.from(sigHeader, "hex");
      const valid = await crypto.subtle.verify("HMAC", key, sigBytes, expected);
      if (!valid) {
        return NextResponse.json({ error: "Invalid HMAC signature" }, { status: 401 });
      }
    }
  }

  // ── VAPID setup ───────────────────────────────────────────────
  const vapidPublic = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublic || !vapidPrivate) {
    return NextResponse.json({ error: "VAPID keys not configured" }, { status: 503 });
  }

  webpush.setVapidDetails(resolveVapidSubject(), vapidPublic, vapidPrivate);

  // ── Time helpers ──────────────────────────────────────────────
  const now = new Date();
  const utcTime  = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;

  // ── Query all enabled workspaces ──────────────────────────────
  let workspaceRows: Array<{
    workspace_id: string;
    currency: string;
    salary: number;
    notification_prefs: Record<string, unknown>;
    monthly_budgets: Record<string, number> | null;
    rollover_enabled: boolean;
    rollover_history: Record<string, number> | null;
    multi_currency_enabled: boolean;
    recurring_expenses: RecurringExpense[] | null;
    wishlist: WishItem[] | null;
    dismissed_recurring_suggestions: string[] | null;
  }>;

  try {
    workspaceRows = await prisma.$queryRawUnsafe<typeof workspaceRows>(
      `SELECT workspace_id, currency, salary::float8 AS salary, notification_prefs,
              monthly_budgets, rollover_enabled, rollover_history, multi_currency_enabled,
              recurring_expenses, wishlist, dismissed_recurring_suggestions
       FROM workspace_settings
       WHERE notification_prefs IS NOT NULL
         AND (notification_prefs->>'enabled')::boolean = true`,
    );
  } catch (e) {
    console.error("[push/send] Query failed:", e);
    return NextResponse.json({ error: "DB query failed" }, { status: 500 });
  }

  // Note: we do not early-return on an empty workspace set — the scheduler must
  // still dispatch any due retries persisted by earlier ticks (see dispatch step).

  // ── Which workspaces have something due this minute ───────────
  type Due = { evening: boolean; weekly: boolean; budget: boolean; morning: boolean; bills: boolean; wish: boolean };
  const due = new Map<string, { row: (typeof workspaceRows)[number]; local: Date; due: Due }>();

  const objectItems = <T,>(x: unknown): T[] =>
    Array.isArray(x) ? (x.filter((i) => i && typeof i === "object") as T[]) : [];

  for (const raw of workspaceRows) {
    // Settings JSON is user-writable: never trust its shape (one poisoned
    // workspace must not stop the tick for everyone else).
    const row = {
      ...raw,
      recurring_expenses: objectItems<RecurringExpense>(raw.recurring_expenses),
      wishlist: objectItems<WishItem>(raw.wishlist),
    };
    const prefs = (row.notification_prefs && typeof row.notification_prefs === "object" ? row.notification_prefs : {}) as Record<string, unknown>;
    row.notification_prefs = prefs;
    let local: Date;
    let t: string;
    try {
      local = wallClock(now, typeof prefs.timezone === "string" ? prefs.timezone : undefined);
      t = hhmm(local);
    } catch {
      continue;
    }
    const remind = (prefs.eveningReminderTime as string) || "21:00";
    const sunday = local.getDay() === 0;
    const weekly = !!prefs.weeklyDigest && sunday && t === remind;
    const d: Due = {
      weekly,
      // On Sundays the digest carries the day; one push, not two.
      evening: !!prefs.eveningReminder && t === remind && !weekly,
      budget: !!prefs.budgetAlerts && t === "12:00",
      morning: !!prefs.smartNudges && t === "09:00",
      // On unless switched off: bill reminders predate the switch.
      bills: prefs.billReminders !== false && t === "09:00" && (row.recurring_expenses?.length ?? 0) > 0,
      // On unless switched off, like bills: someone who keeps a wishlist
      // wants to hear when a thing on it fits.
      wish: prefs.wishAlerts !== false && t === "10:00" && (row.wishlist?.length ?? 0) > 0,
    };
    if (d.weekly || d.evening || d.budget || d.morning || d.bills || d.wish) {
      due.set(row.workspace_id, { row, local, due: d });
    }
  }

  // { workspaceId → payload[] }
  const notifMap = new Map<string, string[]>();
  /** Workspaces whose owner asked for no amounts on the Lock Screen. */
  const discreet = new Set<string>();
  const push = (wid: string, composed: ComposedPush) => {
    const c = discreet.has(wid) ? withoutAmounts(composed) : composed;
    if (!notifMap.has(wid)) notifMap.set(wid, []);
    notifMap.get(wid)!.push(
      JSON.stringify({
        title: c.title,
        body: c.body,
        icon: "/icons/icon-192.png",
        tag: c.tag,
        data: { url: c.url, type: c.type },
      }),
    );
  };

  if (due.size > 0) {
    const ids = [...due.keys()];

    // Seven months of entries: this month plus the six the forecast learns
    // from (the Month screen's own lookback). Indexed on workspace_id.
    const ordinal = (y: number, m: number) => y * 12 + (m - 1);
    const latest = Math.max(...[...due.values()].map((v) => ordinal(v.local.getFullYear(), v.local.getMonth() + 1)));
    const expenseRows = await prisma.$queryRawUnsafe<Array<{
      id: string; workspace_id: string; category: string; amount: number; currency: string | null;
      day: number; month: number; year: number; remark: string | null;
      is_recurring: boolean; recurring_id: string | null;
    }>>(
      `SELECT id, workspace_id, category, amount::float8 AS amount, currency, day, month, year,
              remark, is_recurring, recurring_id
       FROM expenses
       WHERE workspace_id = ANY($1::uuid[])
         AND deleted_at IS NULL
         AND (year * 12 + month - 1) BETWEEN $2 AND $3`,
      ids,
      latest - 7,
      latest + 1,
    );

    // Budget and wishlist alerts already sent this month, read back from the delivery log.
    const sentTags = new Map<string, Set<string>>();
    if ([...due.values()].some((v) => v.due.budget || v.due.wish)) {
      const rows = await prisma.$queryRawUnsafe<Array<{ workspace_id: string; payload: string }>>(
        `SELECT s.workspace_id, d.payload
         FROM push_deliveries d
         JOIN push_subscriptions s ON s.id = d.subscription_id
         WHERE s.workspace_id = ANY($1::uuid[])
           AND d.created_at > now() - interval '45 days'
           AND (d.payload LIKE '%"type":"budget-alert"%' OR d.payload LIKE '%"type":"wish-fits"%')`,
        ids,
      );
      for (const r of rows) {
        try {
          const tag = String(JSON.parse(r.payload).tag ?? "");
          if (!sentTags.has(r.workspace_id)) sentTags.set(r.workspace_id, new Set());
          sentTags.get(r.workspace_id)!.add(tag);
        } catch { /* unreadable payload: ignore */ }
      }
    }

    const byWorkspace = new Map<string, Expense[]>();
    for (const r of expenseRows) {
      const list = byWorkspace.get(r.workspace_id) ?? [];
      list.push({
        id: r.id,
        category: r.category,
        amount: Number(r.amount),
        currency: r.currency ?? undefined,
        day: r.day,
        month: r.month,
        year: r.year,
        remark: r.remark ?? undefined,
        isRecurring: r.is_recurring,
        recurringId: r.recurring_id ?? undefined,
        createdAt: 0,
        updatedAt: 0,
        deletedAt: null,
        deviceId: "server",
      });
      byWorkspace.set(r.workspace_id, list);
    }

    for (const [wid, { row, local, due: d }] of due) {
      try {
        if (row.notification_prefs?.hideAmounts) discreet.add(wid);
        const currency = row.currency || "INR";
        const recurring = row.recurring_expenses ?? [];
        let expenses = byWorkspace.get(wid) ?? [];
        if (row.multi_currency_enabled) {
          // The app converts with live rates; the server has only the fallback
          // table, which is close enough for a sentence that says "about".
          const rates = getFallbackRates(currency);
          expenses = expenses.map((e) =>
            e.currency && e.currency !== currency ? { ...e, amount: convert(e.amount, e.currency, currency, rates) } : e,
          );
        }

        const month = local.getMonth() + 1;
        const year = local.getFullYear();
        const budgetSettings = {
          salary: Number(row.salary) || 0,
          monthlyBudgets: row.monthly_budgets,
          rolloverEnabled: row.rollover_enabled,
          rolloverHistory: row.rollover_history,
          dismissedRecurringSuggestions: row.dismissed_recurring_suggestions,
          recurringExpenses: recurring,
        };
        const budget = resolveMonthBudgetFor(budgetSettings, month, year, expenses);
        const picture = buildMonthPicture({ expenses, recurring, budget, month, year, now: local });
        const wishes = row.wishlist ?? [];

        if (d.weekly) push(wid, composeWeekly(picture, expenses, local, currency, wishes));
        if (d.wish) {
          const w = pickWishAlert(wishes, currency, sentTags.get(wid) ?? new Set(), local);
          if (w) push(wid, w);
        }
        if (d.evening) push(wid, composeEvening(picture, local.getDate(), expenses, currency));
        if (d.morning) {
          const m = composeMorning(picture, local, currency);
          if (m) push(wid, m);
        }
        if (d.bills) for (const b of composeBills(recurring, expenses, local, currency)) push(wid, b);

        if (d.budget) {
          const mk = monthKeyOf(month, year);
          const sent = new Set<string>();
          for (const tag of sentTags.get(wid) ?? []) {
            const v2 = /^budget-(over|pace-over|spent-75)-(\d{4}-\d{2})$/.exec(tag);
            if (v2 && v2[2] === mk) sent.add(v2[1]);
            const v1 = /^budget-alert-(75|100)-(\d{4}-\d{2})$/.exec(tag);
            if (v1 && v1[2] === mk) {
              sent.add(LEGACY_BUDGET_TAGS[v1[1]]);
              if (v1[1] === "100") sent.add("spent-75");
            }
          }
          const alert = pickBudgetAlert(picture, currency, sent);
          if (alert) push(wid, alert);
        }

      } catch (err) {
        // Isolate tenants: log a short id and the error class only (no data).
        console.error(`[push/send] workspace ${wid.slice(0, 8)} skipped: ${(err as Error)?.name ?? "Error"}`);
      }
    }
  }

  // ── Enqueue newly-due notifications as delivery rows ──────────
  // Each (subscription × payload) becomes a `push_deliveries` row so it gains
  // an observable lifecycle and survives transient push-service outages.
  const involvedIds = [...notifMap.keys()];
  let enqueued = 0;

  // Retries persisted by earlier ticks must still go out even if enqueueing fails.
  let dispatched: Awaited<ReturnType<typeof dispatchDueDeliveries>> = { sent: 0, failed: 0, dead: 0 };
  try {
  if (involvedIds.length > 0) {
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { workspaceId: { in: involvedIds } },
    });

    const subsByWorkspace = new Map<string, typeof subscriptions>();
    for (const sub of subscriptions) {
      if (!subsByWorkspace.has(sub.workspaceId)) subsByWorkspace.set(sub.workspaceId, []);
      subsByWorkspace.get(sub.workspaceId)!.push(sub);
    }

    const items: EnqueueItem[] = [];
    for (const [workspaceId, payloads] of notifMap.entries()) {
      const subs = subsByWorkspace.get(workspaceId) ?? [];
      for (const sub of subs) {
        for (const payload of payloads) {
          items.push({ subscriptionId: sub.id, payload, scheduledFor: now });
        }
      }
    }

    enqueued = await enqueueDeliveries(items);
  }
  } finally {
    // ── Dispatch all due deliveries (fresh + retries from earlier ticks) ──
    dispatched = await dispatchDueDeliveries({ now });
  }
  const { sent, failed, dead } = dispatched;

  console.log(
    `[push/send] utc=${utcTime} enqueued=${enqueued} sent=${sent} failed=${failed} dead=${dead}`,
  );

  return NextResponse.json({ sent, failed, dead, enqueued, time: utcTime });
}
