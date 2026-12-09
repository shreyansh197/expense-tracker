import { pickSlip } from "@/components/home/useHomeSlip";

const base = {
  now: new Date(2026, 11, 2),
  recapSeen: null as string | null,
  nudgeOffered: null as string | null,
  nudgeOn: false,
  notificationsPossible: true,
  manualLogs: 0,
  prev: { month: 11, year: 2026, spent: 38210, count: 40, budget: 40000 },
};

describe("Home slip", () => {
  test("recaps last month on the first three days", () => {
    const s = pickSlip(base);
    expect(s).toMatchObject({ kind: "recap", key: "2026-11", label: "November", diff: 1790, over: false });
  });

  test("says over when it was over", () => {
    expect(pickSlip({ ...base, prev: { ...base.prev, spent: 41500 } })).toMatchObject({ over: true, diff: 1500 });
  });

  test("not after the 3rd, not twice, not for an empty or budgetless month", () => {
    expect(pickSlip({ ...base, now: new Date(2026, 11, 4) })).toBeNull();
    expect(pickSlip({ ...base, recapSeen: "2026-11" })).toBeNull();
    expect(pickSlip({ ...base, prev: { ...base.prev, count: 0 } })).toBeNull();
    expect(pickSlip({ ...base, prev: { ...base.prev, budget: 0 } })).toBeNull();
  });

  test("January recaps December of the year before", () => {
    const s = pickSlip({ ...base, now: new Date(2027, 0, 1), prev: { ...base.prev, month: 12, year: 2026 } });
    expect(s).toMatchObject({ key: "2026-12", label: "December" });
  });

  test("offers the nudge once, after the third log, only if it can work", () => {
    const later = { ...base, now: new Date(2026, 11, 10) };
    expect(pickSlip({ ...later, manualLogs: 2 })).toBeNull();
    expect(pickSlip({ ...later, manualLogs: 3 })).toMatchObject({ kind: "nudge" });
    expect(pickSlip({ ...later, manualLogs: 3, nudgeOffered: "1" })).toBeNull();
    expect(pickSlip({ ...later, manualLogs: 3, nudgeOn: true })).toBeNull();
    expect(pickSlip({ ...later, manualLogs: 3, notificationsPossible: false })).toBeNull();
  });

  test("the recap wins when both are due", () => {
    expect(pickSlip({ ...base, manualLogs: 9 })).toMatchObject({ kind: "recap" });
  });
});
