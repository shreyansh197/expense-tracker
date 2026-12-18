/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("roll-over waits for a complete history", () => {
  const src = readSource("contexts/CalculationsContext.tsx");

  test("it waits for the first pull and bails if no pull ever completed", () => {
    expect(src).toContain("await waitForFirstPull();");
    expect(src).toContain("if (getSyncCounters().lastPullAt === 0) return;");
  });
  test("the guard comes before any month is computed and the lock is still released", () => {
    expect(src.indexOf("await waitForFirstPull();")).toBeLessThan(src.indexOf("history[key] !== undefined"));
    expect(src).toContain("computingRef.current = false;");
  });
});

describe("roll-over runs again when the day changes or a pull succeeds", () => {
  const src = readSource("contexts/CalculationsContext.tsx");

  test("the day key and the pulled flag are effect dependencies", () => {
    expect(src).toContain("useUIStore((s) => s.dayKey)");
    expect(src).toContain("onSyncCountersChange((c) => setPulled(c.lastPullAt > 0))");
    expect(src).toMatch(/updateSettings, dayKey, pulled\]\);/);
  });
  test("the months come from the pure helper", () => {
    expect(src).toContain("rolloverMonthsToCompute(new Date())");
  });
});
