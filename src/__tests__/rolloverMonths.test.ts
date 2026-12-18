/// <reference types="jest" />
import { rolloverMonthsToCompute } from "@/lib/rolloverMonths";

describe("rolloverMonthsToCompute", () => {
  afterEach(() => jest.useRealTimers());

  test("on 1 January the newest month is December of last year", () => {
    jest.useFakeTimers().setSystemTime(new Date(2027, 0, 1, 0, 5));
    const months = rolloverMonthsToCompute(new Date());
    expect(months.map((m) => m.key)).toEqual([
      "2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07",
    ]);
    expect(months[0]).toEqual({ key: "2026-12", month: 12, year: 2026 });
  });

  test("the day before, December is not in the list; after midnight it is", () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 31, 23, 59));
    expect(rolloverMonthsToCompute(new Date())[0].key).toBe("2026-11");
    jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
    expect(rolloverMonthsToCompute(new Date())[0].key).toBe("2026-12");
  });

  test("mid-year stays in the same year", () => {
    const keys = rolloverMonthsToCompute(new Date(2026, 6, 15)).map((m) => m.key);
    expect(keys[0]).toBe("2026-06");
    expect(keys[5]).toBe("2026-01");
  });
});
