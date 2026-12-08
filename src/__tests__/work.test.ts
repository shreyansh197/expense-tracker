/// <reference types="jest" />
import { byUrgency, daysUntil, dueLabel, dueState, isoDay, localDay, summarise } from "@/lib/work";
import type { Ledger, Payment } from "@/types";

const ledger = (o: Partial<Ledger>): Ledger => ({
  id: "l", name: "Acme", expectedAmount: 50000, currency: "INR", status: "active", tags: [], notes: "",
  createdAt: 1, updatedAt: 1, deletedAt: null, deviceId: "", ...o,
});
const pay = (o: Partial<Payment>): Payment => ({
  id: Math.random().toString(36), ledgerId: "l", amount: 1000, date: "2026-12-01",
  createdAt: 1, updatedAt: 1, deletedAt: null, deviceId: "", ...o,
});

describe("a date is a day, wherever you are", () => {
  test("a due date is read as local midnight, not UTC", () => {
    // new Date("2026-12-08") is UTC midnight: 05:30 in India, and the
    // evening of the 7th anywhere west of Greenwich.
    const d = localDay("2026-12-08")!;
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2026, 12, 8, 0]);
  });

  test("the server's timestamp form names the same day", () => {
    expect(isoDay(localDay("2026-12-08T00:00:00.000Z")!)).toBe("2026-12-08");
  });

  test("today's date is today's local date, even in the small hours", () => {
    // The old payment form used toISOString(): before 05:30 in India it
    // offered yesterday.
    expect(isoDay(new Date(2026, 11, 8, 1, 15))).toBe("2026-12-08");
  });

  test("a ledger is due on its day, and late only after it", () => {
    const l = ledger({ dueDate: "2026-12-08" });
    expect(dueState(l, 0, new Date(2026, 11, 8, 23, 59)).kind).toBe("today");
    expect(dueState(l, 0, new Date(2026, 11, 7, 20, 0))).toEqual({ kind: "soon", days: 1 });
    expect(dueState(l, 0, new Date(2026, 11, 10, 9, 0))).toEqual({ kind: "late", days: 2 });
    expect(daysUntil("2026-12-08", new Date(2026, 11, 8, 0, 1))).toBe(0);
  });

  test("paid in full is never late", () => {
    expect(dueState(ledger({ dueDate: "2026-01-01" }), 50000, new Date(2026, 11, 8)).kind).toBe("paid");
  });

  test("the words for each state", () => {
    const now = new Date(2026, 11, 8);
    expect(dueLabel({ kind: "late", days: 1 }, "2026-12-07", now)).toBe("1 day late");
    expect(dueLabel({ kind: "soon", days: 1 }, "2026-12-09", now)).toBe("Due tomorrow");
    expect(dueLabel({ kind: "later", days: 30 }, "2027-01-07", now)).toBe("Due 7 Jan 2027");
  });
});

describe("what the page opens on", () => {
  const now = new Date(2026, 11, 8, 10);
  const ledgers = [
    ledger({ id: "a", name: "Late one", dueDate: "2026-12-01", expectedAmount: 30000 }),
    ledger({ id: "b", name: "Soon", dueDate: "2026-12-12", expectedAmount: 20000 }),
    ledger({ id: "c", name: "Undated", expectedAmount: 10000 }),
    ledger({ id: "d", name: "Done", status: "completed", expectedAmount: 5000 }),
    ledger({ id: "e", name: "Paid, open", dueDate: "2026-11-01", expectedAmount: 8000 }),
  ];
  const payments = [
    pay({ ledgerId: "a", amount: 10000, date: "2026-12-02" }),
    pay({ ledgerId: "b", amount: 25000, date: "2026-11-30" }), // overpaid
    pay({ ledgerId: "d", amount: 5000, date: "2026-07-15" }),
    pay({ ledgerId: "e", amount: 8000, date: "2026-10-20" }),
    pay({ ledgerId: "gone", amount: 99999, date: "2026-12-03" }), // a deleted ledger's payment
  ];
  const s = summarise(ledgers, payments, now);

  test("owed is what open ledgers still need, never less than nothing each", () => {
    // a: 20,000 left; b: overpaid, counts 0 not -5,000; c: 10,000.
    expect(s.owed).toBe(30000);
  });

  test("late, open, paid-in-full and settled are separate piles", () => {
    expect(s.late.map((l) => l.id)).toEqual(["a"]);
    // b is overpaid, so it is paid, not open; e is paid though its date has passed.
    expect(s.open.map((l) => l.id)).toEqual(["c"]);
    expect(s.ready.map((l) => l.id).sort()).toEqual(["b", "e"]);
    expect(s.settled.map((l) => l.id)).toEqual(["d"]);
  });

  test("months come from the payment's own day, and orphans count for nothing", () => {
    expect(s.months.map((m) => m.label)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(s.thisMonth).toBe(10000);
    expect(s.months[4].total).toBe(25000);
    expect(s.months[3].total).toBe(8000);
    expect(s.months[0].total).toBe(5000);
  });

  test("ordered by what falls due first, undated last", () => {
    expect(byUrgency([...s.open, s.late[0]], now).map((l) => l.id)).toEqual(["a", "c"]);
  });
});
