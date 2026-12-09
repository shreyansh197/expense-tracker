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
    savedFilters: s.savedFilters || [],
    goals: s.goals || [],
    rolloverEnabled: s.rolloverEnabled ?? false,
    rolloverCap: s.rolloverCap ?? 0,
    rolloverHistory: s.rolloverHistory || {},
    monthlyBudgets: s.monthlyBudgets || {},
    businessMode: s.businessMode ?? false,
    revenueExpectations: s.revenueExpectations || [],
    businessTags: s.businessTags || [],
    dashboardLayout: s.dashboardLayout || undefined,
    multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
    dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
    autoRules: s.autoRules ?? [],
    achievements: s.achievements ?? [],
    activeChallenges: s.activeChallenges ?? [],
    accentColor: s.accentColor,
    sunsetTheme: s.sunsetTheme ?? false,
    notificationPrefs: s.notificationPrefs,
  };

  // IDB storage includes local-only fields (quickTemplates) not yet in Supabase schema.
  await db.settings.put({
    workspaceId: wid,
    ...settingsData,
    quickTemplates: s.quickTemplates ?? [],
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
    sunsetTheme: remote.sunsetTheme || _settings.sunsetTheme || false,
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
      savedFilters: s.savedFilters ?? [],
      goals: s.goals ?? [],
      rolloverEnabled: s.rolloverEnabled ?? false,
      rolloverHistory: s.rolloverHistory ?? {},
      monthlyBudgets: s.monthlyBudgets ?? {},
      businessMode: s.businessMode ?? false,
      revenueExpectations: s.revenueExpectations ?? [],
      businessTags: s.businessTags ?? [],
      dashboardLayout: s.dashboardLayout,
      multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
      autoRules: s.autoRules ?? [],
      achievements: s.achievements ?? [],
      activeChallenges: s.activeChallenges ?? [],
      accentColor: s.accentColor,
      sunsetTheme: s.sunsetTheme ?? false,
      notificationPrefs: s.notificationPrefs,
      quickTemplates: s.quickTemplates ?? [],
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
    console.log(`[settings:apiFetch] Got settings: salary=${s.salary}, updatedAt=${s.updatedAt}`);
    const settings: UserSettings = {
      salary: Number(s.salary) || 0,
      currency: s.currency || "INR",
      categories: s.categories || DEFAULT_CATEGORIES,
      customCategories: s.customCategories || [],
      hiddenDefaults: s.hiddenDefaults || [],
      categoryBudgets: s.categoryBudgets ?? {},
      recurringExpenses: s.recurringExpenses ?? [],
      savedFilters: s.savedFilters ?? [],
      goals: s.goals ?? [],
      rolloverEnabled: s.rolloverEnabled ?? false,
      rolloverHistory: s.rolloverHistory ?? {},
      monthlyBudgets: s.monthlyBudgets ?? {},
      businessMode: s.businessMode ?? false,
      revenueExpectations: s.revenueExpectations ?? [],
      businessTags: s.businessTags ?? [],
      dashboardLayout: s.dashboardLayout ?? undefined,
      multiCurrencyEnabled: s.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: s.dismissedRecurringSuggestions ?? [],
      autoRules: s.autoRules ?? [],
      achievements: s.achievements ?? [],
      activeChallenges: s.activeChallenges ?? [],
      accentColor: s.accentColor ?? undefined,
      sunsetTheme: s.sunsetTheme ?? false,
      notificationPrefs: s.notificationPrefs,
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
      savedFilters: settings.savedFilters ?? [],
      goals: settings.goals ?? [],
      rolloverEnabled: settings.rolloverEnabled ?? false,
      rolloverCap: settings.rolloverCap ?? 0,
      rolloverHistory: settings.rolloverHistory ?? {},
      monthlyBudgets: settings.monthlyBudgets ?? {},
      businessMode: settings.businessMode ?? false,
      revenueExpectations: settings.revenueExpectations ?? [],
      businessTags: settings.businessTags ?? [],
      dashboardLayout: settings.dashboardLayout,
      multiCurrencyEnabled: settings.multiCurrencyEnabled ?? false,
      dismissedRecurringSuggestions: settings.dismissedRecurringSuggestions ?? [],
      autoRules: settings.autoRules ?? [],
      achievements: settings.achievements ?? [],
      activeChallenges: settings.activeChallenges ?? [],
      accentColor: settings.accentColor,
      sunsetTheme: settings.sunsetTheme ?? false,
      notificationPrefs: settings.notificationPrefs,
      updatedAt: settings.updatedAt,
    });

    return settings;
  } catch {
    return null;
  }
}

/** Sync settings from IDB (populated by sync engine). */
export function _syncFromIDB() {
  const userIdAtCallTime = _currentUserId;
  if (!userIdAtCallTime) return;

  loadSettingsFromIDB().then(async (remote) => {
    if (_currentUserId !== userIdAtCallTime) return;

    const local = loadSettings(userIdAtCallTime);
    const bestKnownSalary = Math.max(_settings.salary, local.salary);
    console.log(`[settings:syncFromIDB] remote.salary=${remote?.salary ?? 'null'}, local.salary=${local.salary}, inMemory.salary=${_settings.salary}, best=${bestKnownSalary}`);

    if ((!remote || remote.salary === 0) && bestKnownSalary === 0) {
      console.log(`[settings:syncFromIDB] All sources have salary=0, trying failsafe API fetch…`);
      const apiSettings = await _fetchSettingsFromApi();
      // Whatever the account holds — recurring, categories — not only when
      // it has a budget.
      if (apiSettings && _currentUserId === userIdAtCallTime) adoptRemote(apiSettings, userIdAtCallTime);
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
      // Preserve sunsetTheme from current state if remote doesn't carry it.
      adoptRemote(remote, userIdAtCallTime);
    } else if (localTs > remoteTs && localTs > 0) {
      if (_settings.updatedAt < localTs) _setShared(local);
      pushToApi(local);
    } else {
      // Timestamps equal — use content hash to detect actual differences
      const { settingsContentHash } = await import("./settingsStore");
      if (settingsContentHash(remote) !== settingsContentHash(local)) {
        // Content differs at the same timestamp — prefer LOCAL over remote, same
        // rationale as onSyncPull: guard against an old cached app version on
        // another device that pushed settings without newer fields (e.g.
        // autoRules, monthlyBudgets), silently wiping them on the server.
        // Push local back to repair any server-side data loss.
        if (_settings.updatedAt < localTs) _setShared(local);
        pushToApi(local);
      }
      // Hashes match → already in sync, no action needed
    }
  }).catch(() => {});
}
