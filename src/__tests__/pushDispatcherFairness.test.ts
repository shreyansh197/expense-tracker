/** WP5: per-workspace cap and bounded concurrency in the dispatcher. */
import { dispatchDueDeliveries, type PushDispatcherDb, type PushDeliveryRow, type PushSubscriptionRow } from "@/lib/server/pushDispatcher";

function setup(perWs: Record<string, number>) {
  const deliveries: PushDeliveryRow[] = [];
  const subs: PushSubscriptionRow[] = [];
  for (const [ws, n] of Object.entries(perWs)) {
    const sub = { id: `sub-${ws}`, userId: "u", workspaceId: ws, endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "k", auth: "a" };
    subs.push(sub);
    for (let i = 0; i < n; i++) deliveries.push({ id: `${ws}-${i}`, subscriptionId: sub.id, attempts: 0, payload: "{}" });
  }
  const updated: string[] = [];
  const db: PushDispatcherDb = {
    pushDelivery: {
      createMany: async () => undefined,
      findMany: async () => deliveries,
      update: async ({ where }) => { updated.push(where.id); },
    },
    pushSubscription: { findMany: async () => subs, deleteMany: async () => undefined },
  };
  return { db, updated };
}

test("one workspace cannot take more than its share of a tick", async () => {
  const { db, updated } = setup({ big: 200, small: 3 });
  const r = await dispatchDueDeliveries({ db, send: async () => undefined, perWorkspaceLimit: 50 });
  expect(r.sent).toBe(53);
  expect(updated.filter((id) => id.startsWith("small-"))).toHaveLength(3);
  expect(updated.filter((id) => id.startsWith("big-"))).toHaveLength(50);
});

test("sends run with bounded concurrency", async () => {
  const { db } = setup({ a: 40 });
  let inFlight = 0;
  let peak = 0;
  const send = async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 2));
    inFlight--;
  };
  const r = await dispatchDueDeliveries({ db, send, concurrency: 10 });
  expect(r.sent).toBe(40);
  expect(peak).toBeGreaterThan(1);
  expect(peak).toBeLessThanOrEqual(10);
});
