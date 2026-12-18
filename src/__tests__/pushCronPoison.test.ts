/// <reference types="jest" />
/**
 * Cross-tenant abuse of the notification cron. Any signed-in user can store
 * arbitrary JSON in settings.recurringExpenses / monthlyBudgets / categoryBudgets
 * (validators.ts: z.array(z.unknown()), z.record(z.string(), z.unknown())).
 * /api/push/send then reads every enabled workspace's settings in ONE request.
 *
 * SAFE outcome: one tenant's malformed settings cannot stop the cron from
 * notifying the other tenants who are due in the same minute.
 */
const mockQueryRawUnsafe = jest.fn();
const mockEnqueue = jest.fn(async (items: unknown[]) => items.length);
const mockDispatch = jest.fn(async () => ({ sent: 0, failed: 0, dead: 0 }));

jest.mock("@/lib/server/prisma", () => ({
  prisma: {
    $queryRawUnsafe: (...a: unknown[]) => mockQueryRawUnsafe(...a),
    pushSubscription: {
      findMany: async () => [
        { id: "sub-victim", workspaceId: "ws-victim", endpoint: "https://fcm.googleapis.com/fcm/send/v", p256dh: "k", auth: "a" },
        { id: "sub-attacker", workspaceId: "ws-attacker", endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "k", auth: "a" },
      ],
    },
  },
}));
jest.mock("@/lib/server/rateLimit", () => ({ rateLimit: async () => ({ ok: true }) }));
jest.mock("@/lib/server/pushDispatcher", () => ({
  enqueueDeliveries: (items: unknown[]) => mockEnqueue(items),
  dispatchDueDeliveries: () => mockDispatch(),
}));
jest.mock("web-push", () => ({ __esModule: true, default: { setVapidDetails: jest.fn() } }));
jest.mock("@/lib/server/audit", () => ({ audit: jest.fn(async () => {}) }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/push/send/route";

process.env.CRON_SECRET = "audit-cron-secret";
process.env.VAPID_PUBLIC_KEY = "audit-public";
process.env.VAPID_PRIVATE_KEY = "audit-private";

const NOW = new Date("2026-03-10T15:30:00Z"); // a Tuesday
const prefs = { enabled: true, eveningReminder: true, eveningReminderTime: "15:30", timezone: "UTC", budgetAlerts: true };

function row(id: string, extra: Record<string, unknown> = {}) {
  return {
    workspace_id: id, currency: "INR", salary: 50000, notification_prefs: prefs,
    monthly_budgets: null, rollover_enabled: false, rollover_history: null, multi_currency_enabled: false,
    recurring_expenses: [], wishlist: [], ...extra,
  };
}

const POISONS: Record<string, Record<string, unknown>> = {
  "recurringExpenses: [null]": { recurring_expenses: [null] },
  "recurringExpenses: [{}]": { recurring_expenses: [{}] },
  "recurringExpenses: [{frequency: 7}]": { recurring_expenses: [{ id: "r", category: "rent", amount: 1, day: 1, frequency: 7, active: true, createdAt: 0 }] },
  "recurringExpenses: [\"x\"]": { recurring_expenses: ["x"] },
  "monthlyBudgets: {\"2026-03\": {}}": { monthly_budgets: { "2026-03": {} } },
  "rolloverHistory: {\"2026-02\": null}": { rollover_enabled: true, rollover_history: { "2026-02": null } },
  "notificationPrefs.eveningReminderTime: 42": { notification_prefs: { ...prefs, eveningReminderTime: 42 } },
  "notificationPrefs.timezone: \"Not/AZone\"": { notification_prefs: { ...prefs, timezone: "Not/AZone" } },
};

beforeAll(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
});
afterAll(() => jest.useRealTimers());

describe.each(Object.entries(POISONS))("poisoned tenant settings: %s", (_name, poison) => {
  test("SAFE: the cron still answers 200 and still notifies the other tenant", async () => {
    mockEnqueue.mockClear();
    mockQueryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM workspace_settings")) return [row("ws-attacker", poison), row("ws-victim")];
      return []; // expenses, sent tags
    });
    let status: number | "threw" = "threw";
    let thrown = "";
    try {
      const res = await POST(new NextRequest("http://localhost/api/push/send", { method: "POST", headers: { authorization: "Bearer audit-cron-secret" } }));
      status = res.status;
    } catch (err) {
      /* unhandled: Next answers 500 and nobody is notified this minute */
      thrown = String(err).slice(0, 120);
    }
    const enqueued = (mockEnqueue.mock.calls[0]?.[0] ?? []) as { subscriptionId: string }[];
    expect({ status, thrown, victimNotified: enqueued.some((i) => i.subscriptionId === "sub-victim") }).toEqual({ status: 200, thrown: "", victimNotified: true });
  });
});
