// Node test environment: a small window with storage and events.
const store = new Map<string, string>();
const target = new EventTarget();
Object.assign(globalThis, {
  window: Object.assign(target, {}),
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    clear: () => store.clear(),
  },
});

import { FEATURES, TRY_KEYS, closeDiscover, markDiscovered, nextToTry, parseDiscover, readDiscover, reopenDiscover } from "@/lib/discover";

describe("discover", () => {
  beforeEach(() => localStorage.clear());

  test("every feature Today offers is also on the opening page, with how to try it", () => {
    for (const k of TRY_KEYS) {
      const f = FEATURES.find((x) => x.key === k);
      expect(f?.how).toBeTruthy();
      expect(f?.short).toBeTruthy();
      expect(f!.short.split(" ").length).toBeLessThanOrEqual(8);
    }
    expect(FEATURES[0].key).toBe("number");
  });

  test("bad or foreign storage reads as nothing tried", () => {
    expect(parseDiscover(null)).toEqual({ done: [], off: false });
    expect(parseDiscover("not json")).toEqual({ done: [], off: false });
    expect(parseDiscover(JSON.stringify({ done: ["ask", "nope", "ask"], off: "yes" }))).toEqual({ done: ["ask"], off: false });
  });

  test("using a feature ticks it off once, and the slip moves on", () => {
    let fired = 0;
    window.addEventListener("es:discover", () => fired++);
    markDiscovered("ask");
    markDiscovered("ask");
    expect(fired).toBe(1);
    const s = parseDiscover(readDiscover());
    expect(s.done).toEqual(["ask"]);
    expect(nextToTry(s)).toEqual(["wish", "hadchose", "import"]);
  });

  test("nothing left once everything is tried", () => {
    for (const k of TRY_KEYS) markDiscovered(k);
    expect(nextToTry(parseDiscover(readDiscover()))).toEqual([]);
  });

  test("closed for good, and brought back from You", () => {
    markDiscovered("wish");
    closeDiscover();
    expect(parseDiscover(readDiscover())).toEqual({ done: ["wish"], off: true });
    reopenDiscover();
    expect(parseDiscover(readDiscover())).toEqual({ done: ["wish"], off: false });
  });
});
