import { db } from "@/lib/db";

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
  try {
    db.close();
    await db.delete();
  } catch {
    // A blocked delete (another tab holding it open) still leaves the rest
    // to do; the reload that follows closes the other connections.
  }
  if (typeof localStorage !== "undefined") localStorage.clear();
  if (typeof sessionStorage !== "undefined") sessionStorage.clear();
}
