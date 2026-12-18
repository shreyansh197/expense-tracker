// A sign-out that has not reached the server yet (offline, or the call failed).
// While it is pending the app does not restore the session from the refresh
// cookie, so the next person to open the app on this device is not let in.

export const PENDING_SIGN_OUT_KEY = "expenstream-pending-signout";

export function markPendingSignOut(on: boolean): void {
  try {
    if (on) localStorage.setItem(PENDING_SIGN_OUT_KEY, "1");
    else localStorage.removeItem(PENDING_SIGN_OUT_KEY);
  } catch {
    /* private mode: nothing to remember */
  }
}

export function hasPendingSignOut(): boolean {
  try {
    return localStorage.getItem(PENDING_SIGN_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Ask the server to end this device's session. Needs no access token: the cookie is enough. */
export async function endServerSession(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    return res.ok;
  } catch {
    return false;
  }
}

