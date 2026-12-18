/// <reference types="jest" />
import { _resetLaunch, launchIsWarm, takeLaunchHint } from "@/lib/launch";

/** A browser's two stores, enough for lib/launch. */
class Store {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
(globalThis as unknown as { window: { sessionStorage: Store; localStorage: Store } }).window = { sessionStorage: new Store(), localStorage: new Store() };

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  _resetLaunch();
});

test("a fresh launch is cold and shows the hint once", () => {
  expect(launchIsWarm()).toBe(false);
  expect(takeLaunchHint(1000)).toBe(true);
  expect(takeLaunchHint(1500)).toBe(true); // React's double first render
  expect(takeLaunchHint(9000)).toBe(false); // back to Today later: gone
});

test("back within five minutes in a new session is warm: no hint", () => {
  window.localStorage.setItem("es:last-seen", String(Date.now() - 60_000));
  expect(launchIsWarm()).toBe(true);
  expect(takeLaunchHint()).toBe(false);
});

test("back after a long time is cold again", () => {
  window.localStorage.setItem("es:last-seen", String(Date.now() - 60 * 60_000));
  expect(launchIsWarm()).toBe(false);
});

test("a load in the same tab session (back from sign-in) is cold, however recent", () => {
  window.localStorage.setItem("es:last-seen", String(Date.now() - 10_000));
  window.sessionStorage.setItem("es:session", "1");
  expect(launchIsWarm()).toBe(false);
});

test("the offline cache's quiet reload is warm", () => {
  window.sessionStorage.setItem("es:session", "1");
  window.sessionStorage.setItem("es:quiet-reload", "1");
  expect(launchIsWarm()).toBe(true);
});
