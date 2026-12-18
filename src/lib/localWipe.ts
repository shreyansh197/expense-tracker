import { db } from "@/lib/db";
import { pushMutations } from "@/lib/syncEngine";

/** Per-device keys that describe the deleted ledger rather than the device. */
const LEDGER_KEYS = [
  "expenstream-auto-rules",
  "expenstream-recurring-applied",
  "expenstream-last-category",
  "expenstream-kpi-expanded",
  "expenstream-expenses-sort",
];

/**
 * Forget a workspace on this device after the server has deleted it.
 *
 * The server hard-deletes, so a deletion never reaches a client as a change
 * to pull — and a full re-sync only adds what the server has, it never
 * removes what it lacks. Without this, every entry stayed in IndexedDB and on
 * screen after "Delete everything", and editing any of them pushed it back
 * up to the server the user had just emptied.
 *
 * Pending mutations go too: a queued write for a deleted ledger is either
 * rejected forever or resurrects a row.
 */
export async function wipeLocalWorkspace(workspaceId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.expenses, db.ledgers, db.payments, db.mutations, db.syncMeta, db.settings, db.calcCache],
    async () => {
      await db.expenses.where("workspaceId").equals(workspaceId).delete();
      await db.ledgers.where("workspaceId").equals(workspaceId).delete();
      await db.payments.where("workspaceId").equals(workspaceId).delete();
      await db.mutations.where("workspaceId").equals(workspaceId).delete();
      await db.syncMeta.delete(workspaceId);
      await db.settings.delete(workspaceId);
      // Derived figures, keyed by month rather than by workspace.
      await db.calcCache.clear();
    },
  );

  if (typeof localStorage === "undefined") return;
  for (const key of LEDGER_KEYS) localStorage.removeItem(key);
  // Settings are cached per user under expenstream-settings[-<userId>].
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith("expenstream-settings")) localStorage.removeItem(key);
  }
}

let leavingForGood = false;
let wipeFinished = false;

export const LEAVING_EVENT = "es:leaving-for-good";
export const WIPE_DONE_EVENT = "es:local-wipe-done";

/**
 * True once an account has been deleted and this device is being cleared.
 * Screens still on show read the database that is being removed and can
 * throw; the app shell stops showing them, and both error screens stay quiet
 * instead of showing "That didn't go through".
 */
export function isLeavingForGood(): boolean {
  return leavingForGood;
}

/** True once the device has been cleared, so a reload will find it empty. */
export function isLocalWipeDone(): boolean {
  return wipeFinished;
}

/** Say that this device is being left for good: the app unmounts before the database goes. */
export function markLeavingForGood(): void {
  leavingForGood = true;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(LEAVING_EVENT));
}

export function subscribeLeaving(cb: () => void): () => void {
  window.addEventListener(LEAVING_EVENT, cb);
  return () => window.removeEventListener(LEAVING_EVENT, cb);
}

/** Calls back once the device has been cleared (for the error page, which must not reload before that). */
export function subscribeWipeDone(cb: () => void): () => void {
  window.addEventListener(WIPE_DONE_EVENT, cb);
  return () => window.removeEventListener(WIPE_DONE_EVENT, cb);
}

/**
 * Forget everything on this device, after the account itself is gone.
 *
 * The old delete-account removed a list of localStorage keys and left the
 * whole IndexedDB in place — every entry of every workspace, readable by
 * whoever used the browser next. An account that no longer exists has
 * nothing on this device worth keeping, so all of it goes: the database,
 * and localStorage, which holds the PIN, the cached settings and the
 * sign-in.
 */
export async function wipeEverythingLocal(): Promise<void> {
  markLeavingForGood();
  // Storage first: a database delete that another tab holds up can wait, and
  // the PIN, the cached settings and the signed-in note must be gone by then.
  if (typeof localStorage !== "undefined") localStorage.clear();
  if (typeof sessionStorage !== "undefined") sessionStorage.clear();
  try {
    db.close();
    await db.delete();
  } catch {
    // A blocked delete (another tab holding it open) still leaves the rest
    // to do; the reload that follows closes the other connections.
  } finally {
    wipeFinished = true;
    if (typeof window !== "undefined") window.dispatchEvent(new Event(WIPE_DONE_EVENT));
  }
}

/** Where sign-out leaves its "kept on this device" note for the sign-in screen (this tab only). */
export const SIGN_OUT_NOTE_KEY = "expenstream-signout-note";

export function signOutNote(unsynced: number): string {
  return `${unsynced} ${unsynced === 1 ? "change hasn't" : "changes haven't"} reached your account yet, so ${unsynced === 1 ? "it stays" : "they stay"} on this device until you sign in again.`;
}

const PUSH_TIMEOUT_MS = 10_000;

async function pendingFor(workspaceIds: string[]): Promise<number> {
  let n = 0;
  for (const id of workspaceIds) n += await db.mutations.where("workspaceId").equals(id).count();
  return n;
}

/**
 * Sign-out on a shared or borrowed device must not leave the account's
 * entries readable by the next person. But a change that never reached the
 * server exists only here: wiping it would lose it.
 *
 * So: try once to send what is waiting (10 s at most, per workspace). If
 * anything is still pending, or the count cannot be read, keep EVERYTHING and
 * say how many are unsent. Only a fully synced device is wiped. Call this
 * while still signed in, because pushing needs the session.
 */
export async function wipeForSignOut(workspaceIds: string[]): Promise<{ unsynced: number }> {
  if (workspaceIds.length === 0) return { unsynced: 0 };
  try {
    let pending = await pendingFor(workspaceIds);
    if (pending > 0) {
      for (const id of workspaceIds) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            pushMutations(id),
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, PUSH_TIMEOUT_MS);
            }),
          ]);
        } catch {
          // Offline or refused: the recount below decides.
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
      pending = await pendingFor(workspaceIds);
    }
    if (pending > 0) return { unsynced: pending };
    for (const id of workspaceIds) await wipeLocalWorkspace(id);
    return { unsynced: 0 };
  } catch {
    // Any doubt: keep everything.
    return { unsynced: 1 };
  }
}
