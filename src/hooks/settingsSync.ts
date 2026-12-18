/**
 * Settings sync — handles IDB read/write and API push/fetch.
 * Extracted from useSettings.ts for separation of concerns.
 */
import { getActiveWorkspaceId, isAuthenticated, authFetch } from "@/lib/authClient";
import { db } from "@/lib/db";
import {
  makeIdempotencyKey,
  enqueueMutation,
  trySyncPush,
  getClockSkewMs,
} from "@/lib/syncEngine";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import type { UserSettings } from "@/types";
import { uniqueById } from "@/lib/settingsRecovery";
import {
  DEFAULT_SETTINGS,
  _settings,
  _setShared,
  _currentUserId,
  loadSettings,
  saveLocal,
  storageKeyForUser,
  isSeeded,
  markSeeded,
  readUnseededPatch,
  clearUnseededPatch,
} from "./settingsStore";

/** Push settings via sync/commit API — never pushes unmodified defaults */
/**
 * keys: send only these fields — every ordinary change. Without keys the
 * whole object goes, which is only ever a repair, and only from a phone
 * that is seeded (see settingsStore): a fresh install's whole object is
 * DEFAULT_SETTINGS, and sending it wiped accounts.
 */
export async function pushToApi(s: UserSettings, keys?: readonly (keyof UserSettings)[]) {
  if (s.updatedAt === 0) return;
  const wid = getActiveWorkspaceId();
  if (!wid || !isAuthenticated()) return;
  if (!keys && !isSeeded()) {
    console.log("[settings:push] Skipping full push — this phone hasn't received the account's settings yet");
    return;
  }

  // Data to sync to Supabase — only columns that exist in the remote schema.
  const settingsData = {
    salary: s.salary,
    currency: s.currency,
    categories: s.categories,
    customCategories: s.customCategories,
    hiddenDefaults: s.hiddenDefaults,
    categoryBudgets: s.categoryBudgets || {},
    recurringExpenses: s.recurringExpenses || [],
    rolloverEnabled: s.rolloverEnabled ?? false,
    rolloverHistory: s.rolloverHistory || {},
    monthlyBudgets: s.monthlyBudgets || {},
    businessMode: s.businessMode ?? false,
    multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
    dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
    notificationPrefs: s.notificationPrefs,
    wishlist: s.wishlist ?? [],
    essentialCategories: s.essentialCategories ?? null,
  };

  await db.settings.put({
    workspaceId: wid,
    ...settingsData,
    updatedAt: s.updatedAt,
  });

  const data = keys
    ? Object.fromEntries(Object.entries(settingsData).filter(([k]) => (keys as readonly string[]).includes(k)))
    : settingsData;
  if (Object.keys(data).length === 0) return;

  await enqueueMutation({
    table: "workspace_settings",
    operation: "upsert",
    data,
    idempotencyKey: makeIdempotencyKey(),
  }, wid);

  trySyncPush(wid);
}

/**
 * Take the account's settings as this phone's: anything changed here before
 * they arrived is laid over them (it was already sent, field by field), and
 * from now on this phone is seeded.
 */
export function adoptRemote(remote: UserSettings, userId: string | null = _currentUserId): UserSettings {
  const merged: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...remote,
    ...readUnseededPatch(userId),
  };
  // A copy saved twice under one id would count twice in every total.
  merged.recurringExpenses = uniqueById(merged.recurringExpenses ?? []);
  merged.customCategories = uniqueById(merged.customCategories ?? []);
  if (userId) localStorage.setItem(storageKeyForUser(userId), JSON.stringify(merged));
  else saveLocal(merged);
  _setShared(merged);
  markSeeded(userId);
  clearUnseededPatch(userId);
  return merged;
}

/** Load settings from IDB (populated by sync engine pulls) */
export async function loadSettingsFromIDB(): Promise<UserSettings | null> {
  const wid = getActiveWorkspaceId();
  if (!wid) return null;

  try {
    const s = await db.settings.get(wid);
    if (!s) return null;

    return {
      salary: s.salary,
      currency: s.currency,
      categories: s.categories || DEFAULT_CATEGORIES,
      customCategories: s.customCategories || [],
      hiddenDefaults: s.hiddenDefaults || [],
      categoryBudgets: s.categoryBudgets ?? {},
      recurringExpenses: s.recurringExpenses ?? [],
      rolloverEnabled: s.rolloverEnabled ?? false,
      rolloverHistory: s.rolloverHistory ?? {},
      monthlyBudgets: s.monthlyBudgets ?? {},
      businessMode: s.businessMode ?? false,
      multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
      notificationPrefs: s.notificationPrefs,
      wishlist: s.wishlist ?? [],
      essentialCategories: s.essentialCategories ?? null,
      createdAt: Date.now(),
      updatedAt: s.updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Failsafe: directly fetch settings from the API when IDB + localStorage
 * both have default/empty settings.
 */
let _directFetchDone = false;
/** Reset the one-time failsafe flag so a new user session can trigger a fresh fetch. */
export function resetDirectFetchDone() { _directFetchDone = false; }
export async function _fetchSettingsFromApi(): Promise<UserSettings | null> {
  if (_directFetchDone) return null;

  const wid = getActiveWorkspaceId();
  if (!wid || !isAuthenticated()) return null;

  _directFetchDone = true;

  try {
    console.log(`[settings:apiFetch] Fetching settings directly from API for workspace=${wid.slice(0,8)}…`);
    const res = await authFetch(`/api/sync/changes?workspaceId=${encodeURIComponent(wid)}&since=1970-01-01T00:00:00.000Z`);
    if (!res.ok) { console.log(`[settings:apiFetch] HTTP ${res.status}`); return null; }

    const data = await res.json();
    if (!data.changes?.settings) { console.log(`[settings:apiFetch] No settings in response`); return null; }

    const s = data.changes.settings;
    console.log(`[settings:apiFetch] Got settings (updatedAt=${s.updatedAt})`);
    const settings: UserSettings = {
      salary: Number(s.salary) || 0,
      currency: s.currency || "INR",
      categories: s.categories || DEFAULT_CATEGORIES,
      customCategories: s.customCategories || [],
      hiddenDefaults: s.hiddenDefaults || [],
      categoryBudgets: s.categoryBudgets ?? {},
      recurringExpenses: s.recurringExpenses ?? [],
      rolloverEnabled: s.rolloverEnabled ?? false,
      rolloverHistory: s.rolloverHistory ?? {},
      monthlyBudgets: s.monthlyBudgets ?? {},
      businessMode: s.businessMode ?? false,
      multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
      notificationPrefs: s.notificationPrefs,
      wishlist: Array.isArray(s.wishlist) ? s.wishlist : [],
      essentialCategories: Array.isArray(s.essentialCategories) ? s.essentialCategories : null,
      createdAt: Date.now(),
      updatedAt: new Date(s.updatedAt).getTime(),
    };

    await db.settings.put({
      workspaceId: wid,
      salary: settings.salary,
      currency: settings.currency,
      categories: settings.categories,
      customCategories: settings.customCategories,
      hiddenDefaults: settings.hiddenDefaults,
      categoryBudgets: settings.categoryBudgets ?? {},
      recurringExpenses: settings.recurringExpenses ?? [],
      rolloverEnabled: settings.rolloverEnabled ?? false,
      rolloverHistory: settings.rolloverHistory ?? {},
      monthlyBudgets: settings.monthlyBudgets ?? {},
      businessMode: settings.businessMode ?? false,
      multiCurrencyEnabled: settings.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: settings.dismissedRecurringSuggestions ?? [],
      notificationPrefs: settings.notificationPrefs,
      wishlist: settings.wishlist ?? [],
      essentialCategories: settings.essentialCategories ?? null,
      updatedAt: settings.updatedAt,
    });

    return settings;
  } catch {
    return null;
  }
}

/** A device clock this far ahead of the server's can no longer be trusted to say "my copy is newer". */
const CLOCK_SKEW_LIMIT_MS = 120_000;

/**
 * Local settings look newer than the account's. Before pushing the whole
 * object back (which overwrites changes other devices made):
 *  - a change of ours still waiting in the queue will push itself: do nothing;
 *  - a device clock that runs fast only *looks* newer: take the account's copy;
 *  - otherwise push local, as before.
 */
export async function resolveLocalNewer(
  local: UserSettings,
  remote: UserSettings,
  userId: string | null,
  push: (s: UserSettings) => void,
): Promise<void> {
  const wid = getActiveWorkspaceId();
  if (wid) {
    const pending = await db.mutations
      .where("workspaceId").equals(wid)
      .filter((m) => m.table === "workspace_settings")
      .count();
    if (pending > 0) {
      if (_settings.updatedAt < (local.updatedAt || 0)) _setShared(local);
      return;
    }
  }
  if (getClockSkewMs() > CLOCK_SKEW_LIMIT_MS) {
    adoptRemote(remote, userId);
    return;
  }
  if (_settings.updatedAt < (local.updatedAt || 0)) _setShared(local);
  push(local);
}

/** Sync settings from IDB (populated by sync engine). */
export function _syncFromIDB() {
  const userIdAtCallTime = _currentUserId;
  if (!userIdAtCallTime) return;

  loadSettingsFromIDB().then(async (remote) => {
    if (_currentUserId !== userIdAtCallTime) return;

    const local = loadSettings(userIdAtCallTime);
    const bestKnownSalary = Math.max(_settings.salary, local.salary);
    console.log(`[settings:syncFromIDB] remote=${remote ? "present" : "null"}, local.updatedAt=${local.updatedAt}`);

    if ((!remote || remote.salary === 0) && bestKnownSalary === 0) {
      console.log(`[settings:syncFromIDB] All sources have salary=0, trying failsafe API fetch…`);
      const apiSettings = await _fetchSettingsFromApi();
      // Whatever the account holds — recurring, categories — not only when
      // it has a budget.
      if (_currentUserId === userIdAtCallTime) {
        // The one direct fetch can fail; the account's copy may already be in IDB.
        if (apiSettings) adoptRemote(apiSettings, userIdAtCallTime);
        else if (remote) adoptRemote(remote, userIdAtCallTime);
      }
      return;
    }

    if (!remote) return;

    if (!isSeeded(userIdAtCallTime)) {
      // A fresh phone: the account is the truth, whatever the timestamps say.
      adoptRemote(remote, userIdAtCallTime);
      return;
    }

    if (remote.salary === 0 && bestKnownSalary > 0) {
      const best = _settings.salary >= local.salary ? _settings : local;
      if (best.updatedAt > 0) pushToApi(best);
      if (_settings.salary < bestKnownSalary) {
        const merged = { ...local, salary: bestKnownSalary };
        saveLocal(merged);
        _setShared(merged);
      }
      return;
    }

    const localTs = local.updatedAt || 0;
    const remoteTs = remote.updatedAt || 0;

    if (remoteTs > localTs) {
      // Remote is newer — take it as-is (pure LWW).
      // Do NOT merge collection fields here: mergeById cannot distinguish
      // "intentionally deleted" from "never added" without tombstones,
      // causing deleted rules to be resurrected from stale local state.
      adoptRemote(remote, userIdAtCallTime);
    } else if (localTs > remoteTs && localTs > 0) {
      await resolveLocalNewer(local, remote, userIdAtCallTime, (s) => void pushToApi(s));
    } else {
      // Timestamps equal — use content hash to detect actual differences
      const { settingsContentHash } = await import("./settingsStore");
      if (settingsContentHash(remote) !== settingsContentHash(local)) {
        // Content differs at the same timestamp — prefer LOCAL over remote, same
        // rationale as onSyncPull: guard against an old cached app version on
        // another device that pushed settings without newer fields (e.g.
        // monthlyBudgets), silently wiping them on the server.
        // Push local back to repair any server-side data loss.
        if (_settings.updatedAt < localTs) _setShared(local);
        pushToApi(local);
      }
      // Hashes match → already in sync, no action needed
    }
  }).catch(() => {});
}
