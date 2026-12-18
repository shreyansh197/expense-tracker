/**
 * Is this page load a fresh launch (cold) or a quick reopen (warm)?
 *
 * Worked out once per page load, before anything stamps the time, and shared:
 * the launch splash plays in full only when cold, and Today's "Tap the
 * number" hint shows only then too.
 *
 * Only a fresh launch can be warm. A load inside the same tab session (back
 * from Google sign-in, sign-out, a reload) is not a reopen: a new user coming
 * back from sign-in sees the whole splash. The one exception is the reload the
 * offline cache does the first time it takes over, after the splash has
 * already landed: that one is quiet (es:quiet-reload, set by the service
 * worker registration).
 */

/** Back within this long counts as a warm start. */
export const WARM_MS = 5 * 60 * 1000;

let cached: boolean | null = null;

export function launchIsWarm(): boolean {
  if (cached !== null) return cached;
  let warm = false;
  try {
    const quiet = window.sessionStorage.getItem("es:quiet-reload") === "1";
    window.sessionStorage.removeItem("es:quiet-reload");
    const sameSession = window.sessionStorage.getItem("es:session") === "1";
    window.sessionStorage.setItem("es:session", "1");
    const last = Number(window.localStorage.getItem("es:last-seen") ?? 0);
    warm = quiet || (!sameSession && last > 0 && Date.now() - last < WARM_MS);
  } catch {
    /* storage blocked: treat as cold */
  }
  cached = warm;
  return warm;
}

let hintAt = 0;
/**
 * Today's "Tap the number" hint: once per cold launch, on the first Today of
 * that launch; any later Today in the same page load goes without it. A second
 * ask within two seconds (React running a first render twice) gets the same yes.
 */
export function takeLaunchHint(now: number = Date.now()): boolean {
  if (launchIsWarm()) return false;
  if (hintAt === 0) {
    hintAt = now;
    return true;
  }
  return now - hintAt < 2000;
}

/** Tests only. */
export function _resetLaunch(): void {
  cached = null;
  hintAt = 0;
}
