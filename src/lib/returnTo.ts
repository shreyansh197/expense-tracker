/**
 * Where to go once signed in.
 *
 * An invite or device link opened while signed out has to survive the trip
 * through the sign-in screen; it used to be sent to /login?invite=…, which
 * only redirected home and dropped the token on the floor.
 */
const KEY = "expenstream-return-to";

/** Only these come back: a stored path is never trusted to go anywhere else. */
const ALLOWED = /^\/(invite|device-link)\/[A-Za-z0-9_-]+$/;

export function rememberReturn(path: string) {
  if (!ALLOWED.test(path)) return;
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    /* no storage: they will have to open the link again */
  }
}

/** Reads and clears it. */
export function takeReturn(): string | null {
  try {
    const path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return path && ALLOWED.test(path) ? path : null;
  } catch {
    return null;
  }
}
