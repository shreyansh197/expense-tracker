/// <reference types="jest" />

import { computeCursor } from "@/lib/server/syncCursor";

const at = (ms: number) => ({ updatedAt: new Date(ms) });

describe("computeCursor", () => {
  const since = new Date(1_000);

  test("returns the newest change when no table is capped", () => {
    const result = computeCursor(since, [
      { rows: [at(2_000), at(3_000)], pageSize: 1000 },
      { rows: [at(2_500)], pageSize: 200 },
      { rows: [at(9_000)], pageSize: Infinity },
    ]);
    expect(result).toEqual({ cursor: new Date(9_000).toISOString(), hasMore: false });
  });

  test("keeps the previous cursor when nothing changed", () => {
    expect(computeCursor(since, [{ rows: [], pageSize: 200 }])).toEqual({
      cursor: since.toISOString(),
      hasMore: false,
    });
  });

  test("never advances past rows cut off by a capped table", () => {
    // 200 ledgers were returned up to t=2000, but expenses changed up to t=50000.
    // Using the newest expense time would permanently skip ledgers after t=2000.
    const ledgers = [at(1_500), at(2_000)];
    const result = computeCursor(since, [
      { rows: [at(50_000)], pageSize: 1000 },
      { rows: ledgers, pageSize: 2 },
    ]);
    expect(result.hasMore).toBe(true);
    expect(new Date(result.cursor).getTime()).toBeLessThan(2_000);
  });

  test("re-sends rows tied with the last capped row", () => {
    const result = computeCursor(since, [{ rows: [at(1_500), at(2_000)], pageSize: 2 }]);
    expect(new Date(result.cursor).getTime()).toBe(1_999);
  });

  test("a capped page made of one timestamp still makes progress", () => {
    const result = computeCursor(since, [{ rows: [at(2_000), at(2_000)], pageSize: 2 }]);
    expect(new Date(result.cursor).getTime()).toBe(2_000);
    expect(result.hasMore).toBe(true);
  });

  test("never moves the cursor behind the request", () => {
    const result = computeCursor(since, [{ rows: [at(1_000), at(1_001)], pageSize: 2 }]);
    expect(new Date(result.cursor).getTime()).toBeGreaterThanOrEqual(since.getTime());
  });
});
