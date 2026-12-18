import { db, migrateFromLocalStorage } from "./db";
import type { IDBMutation, IDBExpense, IDBLedger, IDBPayment } from "./db";
import type { Table } from "dexie";
import { authFetch, getActiveWorkspaceId, isAuthenticated, subscribeAuth } from "./authClient";
import { supabase } from "./supabase";
import { encryptJSON, decryptJSON, hasEncryptionKey, storeEncryptionKey } from "./crypto";
import * as Sentry from "@sentry/nextjs";

// ── Sync logging — visible in browser console for debugging ──

const SYNC_LOG = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_SYNC_LOG === "true";
function syncLog(tag: string, ...args: unknown[]) {
  if (SYNC_LOG) console.log(`[sync:${tag}]`, ...args);
}
function syncWarn(tag: string, ...args: unknown[]) {
  console.warn(`[sync:${tag}]`, ...args);
}
function syncErr(tag: string, ...args: unknown[]) {
  console.error(`[sync:${tag}]`, ...args);
  // Report sync errors to Sentry for observability
  const message = args.map(a => (a instanceof Error ? a.message : String(a))).join(" ");
  const error = args.find(a => a instanceof Error) as Error | undefined;
  Sentry.captureException(error ?? new Error(`[sync:${tag}] ${message}`));
}

// ── Network budgets ──

/**
 * `next dev` compiles an API route the first time it is requested, and that
 * compile is billed to the request: the first `/api/sync/changes` after a cold
 * start has been measured at 20–35s. No budget worth shipping survives that, so
 * development gets a much larger one and production keeps the real number.
 */
const TIMEOUT_SCALE = process.env.NODE_ENV === "development" ? 4 : 1;

const PUSH_MS = 30_000;
const PULL_MS = 15_000;
/** A full sync downloads the whole history, so it gets the longer budget. */
const PULL_FULL_MS = 45_000;
const AUDIT_MS = 10_000;

/**
 * How many polls in a row have come back with nothing.
 *
 * A fixed 10s idle poll is six requests a minute from every open tab for as
 * long as the app is open, and almost all of them are answered "nothing".
 * Changes made on another device do not wait for it — they arrive over the
 * Supabase broadcast channel, and a broadcast, a mutation, coming back
 * online or the tab being looked at again all reset this. The poll is the
 * net under a missed broadcast, and a net does not need checking every ten
 * seconds.
 */
let _quietPulls = 0;

/** Whatever woke the app up gets the fast poll back. */
function _wakePoll() {
  _quietPulls = 0;
}

/**
 * The backstop around a whole cycle, for a hang the per-fetch budgets cannot
 * see — a wedged Dexie transaction, say.
 *
 * It has to outlast the work it wraps or it fires first, and then every slow
 * sync is reported as a master timeout rather than as the one request that
 * was slow. A push and a full pull run back to back, so the floor is their
 * sum; the slack on top is for the migration and the IndexedDB writes
 * between them.
 */
const MASTER_MS = PUSH_MS + PULL_FULL_MS + 30_000;

function scaled(ms: number): number {
  return ms * TIMEOUT_SCALE;
}

function netTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(scaled(ms));
}

/**
 * A timed-out or aborted fetch is a network condition, not a fault — it is what
 * a tunnel, hotel wifi or a cold server looks like from here. Routing it through
 * `syncErr` files it in Sentry, where a few thousand of them bury the errors
 * that mean something. The failure is still recorded and still retried; only the
 * severity changes.
 *
 * Deliberately narrow: `TypeError` (a failed fetch) is left out because these
 * catch blocks also wrap the merge logic, where a TypeError is a real bug.
 */
function isNetworkBlip(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
}

// ── Notification system for hooks to react to IDB changes ──

type SyncListener = () => void;
const _syncListeners = new Set<SyncListener>();

export function onSyncPull(fn: SyncListener): () => void {
  _syncListeners.add(fn);
  return () => { _syncListeners.delete(fn); };
}

function _notifySyncPull() {
  _syncListeners.forEach((fn) => fn());
}

// ── Observable sync status for UI ──

type SyncPhase = "idle" | "syncing" | "error";
let _syncPhase: SyncPhase = "idle";
const _syncPhaseListeners = new Set<(phase: SyncPhase) => void>();

function _setSyncPhase(phase: SyncPhase) {
  if (_syncPhase === phase) return;
  _syncPhase = phase;
  _syncPhaseListeners.forEach((fn) => fn(phase));
}

export function getSyncPhase(): SyncPhase { return _syncPhase; }

export function onSyncPhaseChange(fn: (phase: SyncPhase) => void): () => void {
  _syncPhaseListeners.add(fn);
  return () => { _syncPhaseListeners.delete(fn); };
}

// ── Session-scoped sync counters (in-memory only, no PII / no money) ──

export interface SyncCounters {
  /** Successful pull page responses received (per HTTP call). */
  pullBatches: number;
  /** Push batches sent to /api/sync/commit (100-item chunks). */
  pushBatches: number;
  /** Rows where local IDB.updatedAt was newer than the incoming server row. */
  conflicts: number;
  /** Push or pull HTTP/network failures observed this session. */
  failures: number;
  /** Epoch ms of the last successful pull (0 = never this session). */
  lastPullAt: number;
  /** Epoch ms of the last successful push batch (0 = never this session). */
  lastPushAt: number;
  /**
   * Short, redacted description of the most recent sync error (tag + status/message).
   * Never contains monetary values, user data, request bodies, or auth tokens.
   */
  lastError: string | null;
  /** Epoch ms the counters were last reset (session start or explicit reset). */
  resetAt: number;
}

function _emptyCounters(): SyncCounters {
  return {
    pullBatches: 0,
    pushBatches: 0,
    conflicts: 0,
    failures: 0,
    lastPullAt: 0,
    lastPushAt: 0,
    lastError: null,
    resetAt: Date.now(),
  };
}

let _counters: SyncCounters = _emptyCounters();
const _countersListeners = new Set<(c: SyncCounters) => void>();

function _emitCounters() {
  const snapshot = { ..._counters };
  _countersListeners.forEach((fn) => fn(snapshot));
}

let _clockSkewMs = 0;

/** Device clock minus server clock, in ms, as of the last pull (0 until one has run). */
export function getClockSkewMs(): number {
  return _clockSkewMs;
}

/** Return a snapshot of the current session's sync counters. */
export function getSyncCounters(): SyncCounters {
  return { ..._counters };
}

/** Subscribe to counter changes. Returns an unsubscribe fn. */
export function onSyncCountersChange(fn: (c: SyncCounters) => void): () => void {
  _countersListeners.add(fn);
  return () => { _countersListeners.delete(fn); };
}

/** Reset all counters and last-error to their initial values. (Used by the sync tests.) */
export function resetSyncCounters(): void {
  _counters = _emptyCounters();
  _emitCounters();
}

/**
 * Record a sync error for diagnostics. `tag` identifies the phase (pull/push/etc.).
 * `detail` must be pre-redacted — never pass request bodies or amounts.
 */
function _recordFailure(tag: string, detail: string) {
  _counters = {
    ..._counters,
    failures: _counters.failures + 1,
    lastError: `[${tag}] ${detail}`.slice(0, 200),
  };
  _emitCounters();
}

// ── Workspace access denied observable ──

type AccessDeniedListener = (workspaceId: string) => void;
const _accessDeniedListeners = new Set<AccessDeniedListener>();

export function onWorkspaceAccessDenied(fn: AccessDeniedListener): () => void {
  _accessDeniedListeners.add(fn);
  return () => { _accessDeniedListeners.delete(fn); };
}

function _notifyAccessDenied(workspaceId: string) {
  syncWarn("pull", `Access denied (403) for workspace ${workspaceId.slice(0, 8)}…`);
  _accessDeniedListeners.forEach((fn) => fn(workspaceId));
}

// ── Per-field money-conflict registry (T-2.3.1) ──
//
// Money fields (`amount`, `expectedAmount`) are NEVER silently overwritten by a
// pull. When the local copy has diverged from the incoming server row, the sync
// engine keeps the local value and records a pending conflict here instead of
// auto-merging. A contested value is only reconciled when the user makes an
// explicit choice via `resolveMoneyConflict` (surfaced by the ConflictReviewSheet
// in a later task). Non-money fields continue to use deterministic timestamp
// last-writer-wins. See Architecture §18.1.

export type ConflictEntity = "expense" | "ledger" | "payment";
export type ConflictChoice = "mine" | "theirs";

export interface MoneyConflict {
  /** Stable identity: `${entity}:${id}:${field}`. */
  key: string;
  entity: ConflictEntity;
  /** Record id (UUID). */
  id: string;
  workspaceId: string;
  /** Contested money field (`amount` | `expectedAmount`). */
  field: string;
  /** Value currently held locally (kept until the user resolves). */
  localValue: number;
  /** Value the server proposed in the pull. */
  serverValue: number;
  /** Local record `updatedAt` at detection time (epoch ms). */
  localUpdatedAt: number;
  /** Server row `updatedAt` at detection time (epoch ms). */
  serverUpdatedAt: number;
  /** Epoch ms the conflict was first detected. */
  detectedAt: number;
}

/** Money fields that must never be silently overwritten, keyed by entity. */
const MONEY_FIELDS: Record<ConflictEntity, readonly string[]> = {
  expense: ["amount"],
  ledger: ["expectedAmount"],
  payment: ["amount"],
};

/** Server mutation table for each conflict entity. */
const CONFLICT_TABLE: Record<ConflictEntity, IDBMutation["table"]> = {
  expense: "expenses",
  ledger: "business_ledgers",
  payment: "business_payments",
};

/** Registry keys for every money field of a record (used to clear on delete). */
function _conflictKeysFor(entity: ConflictEntity, id: string): string[] {
  return MONEY_FIELDS[entity].map((field) => `${entity}:${id}:${field}`);
}

const _pendingConflicts = new Map<string, MoneyConflict>();
// Money value the user committed to for a key that has not yet converged on the
// server (corrective push still in flight). Guards against a resolved conflict
// spontaneously re-opening on the next pull before the server catches up.
const _resolvedIntents = new Map<string, number>();
const _conflictListeners = new Set<(conflicts: MoneyConflict[]) => void>();

function _conflictSnapshot(workspaceId?: string): MoneyConflict[] {
  const all = Array.from(_pendingConflicts.values());
  return workspaceId ? all.filter((c) => c.workspaceId === workspaceId) : all;
}

function _emitConflicts() {
  const snapshot = _conflictSnapshot();
  _conflictListeners.forEach((fn) => fn(snapshot));
}

/** Snapshot of unresolved money conflicts (optionally scoped to a workspace). */
export function getPendingMoneyConflicts(workspaceId?: string): MoneyConflict[] {
  return _conflictSnapshot(workspaceId);
}

/** Subscribe to money-conflict changes. Returns an unsubscribe fn. */
export function onMoneyConflictsChange(
  fn: (conflicts: MoneyConflict[]) => void,
): () => void {
  _conflictListeners.add(fn);
  return () => { _conflictListeners.delete(fn); };
}

/**
 * Reconcile the conflict registry after a pull: register newly-detected
 * conflicts (refreshing the server value on re-detection) and clear any whose
 * values have since converged or been superseded. Emits once if anything changed.
 */
function _reconcileConflicts(detected: MoneyConflict[], resolvedKeys: string[]): void {
  let changed = false;
  for (const c of detected) {
    _pendingConflicts.set(c.key, c);
    changed = true;
  }
  for (const key of resolvedKeys) {
    if (_pendingConflicts.delete(key)) changed = true;
    _resolvedIntents.delete(key);
  }
  if (changed) _emitConflicts();
}

/** Clear all pending money conflicts (used on engine stop / workspace reset). */
export function clearMoneyConflicts(): void {
  _resolvedIntents.clear();
  if (_pendingConflicts.size === 0) return;
  _pendingConflicts.clear();
  _emitConflicts();
}

/**
 * Per-field last-writer-wins merge for a pulled record.
 *
 *  - Non-money fields follow deterministic timestamp LWW (newer `updatedAt` wins).
 *  - Money fields are preserved locally on collision and returned as pending
 *    conflicts; they are never silently overwritten by the server.
 *
 * A money field is contested when local and server disagree AND the local copy
 * has diverged — either it is strictly newer than the incoming row, there is an
 * un-pushed local edit queued, or a prior conflict on the same field is still
 * awaiting the user. `existing` being undefined means the row is new, so the
 * server record is taken verbatim.
 */
function _mergePulledRecord<T extends { updatedAt: number }>(
  entity: ConflictEntity,
  workspaceId: string,
  id: string,
  existing: T | undefined,
  serverRecord: T,
  serverUpdatedAt: number,
  hasPendingLocalEdit: boolean,
): { merged: T; conflicts: MoneyConflict[]; resolvedKeys: string[] } {
  if (!existing) return { merged: serverRecord, conflicts: [], resolvedKeys: [] };

  const serverNewer = serverUpdatedAt >= existing.updatedAt;
  // Non-money fields resolve by whole-record timestamp LWW.
  const merged = { ...(serverNewer ? serverRecord : existing) } as T;
  const conflicts: MoneyConflict[] = [];
  const resolvedKeys: string[] = [];

  const ex = existing as Record<string, unknown>;
  const sv = serverRecord as Record<string, unknown>;
  const mg = merged as Record<string, unknown>;

  for (const field of MONEY_FIELDS[entity]) {
    const localValue = ex[field] as number;
    const serverValue = sv[field] as number;
    const key = `${entity}:${id}:${field}`;
    const existingConflict = _pendingConflicts.get(key);
    const intent = _resolvedIntents.get(key);

    if (localValue === serverValue) {
      // Values agree — nothing contested. Drop any open conflict / resolution
      // intent that has since converged (LWW already placed the agreed value).
      if (existingConflict || intent !== undefined) resolvedKeys.push(key);
      continue;
    }

    if (intent !== undefined && localValue === intent) {
      // The user already resolved this field to the current local value; the
      // server just hasn't converged yet (corrective push still in flight).
      // Keep local and stay silent — never re-open a resolved conflict.
      mg[field] = localValue;
      continue;
    }

    // Values differ: contested if the local copy has diverged (strictly newer
    // or an un-pushed edit) or a prior conflict on this field is still open.
    const contested =
      existingConflict !== undefined ||
      existing.updatedAt > serverUpdatedAt ||
      hasPendingLocalEdit;

    if (contested) {
      // Keep the local value and defer to an explicit user choice.
      mg[field] = localValue;
      conflicts.push({
        key,
        entity,
        id,
        workspaceId,
        field,
        localValue,
        serverValue,
        localUpdatedAt: existing.updatedAt,
        serverUpdatedAt,
        detectedAt: existingConflict?.detectedAt ?? Date.now(),
      });
    }
    // Otherwise the server row is the later write — timestamp LWW already put
    // the server value in `merged`.
  }

  return { merged, conflicts, resolvedKeys };
}

/**
 * Resolve a deferred money conflict with an explicit user choice. This is the
 * ONLY path that reconciles a contested money field — a pull never resolves one
 * on its own.
 *
 *  - `"mine"`   keeps the local value and re-queues it so the server converges.
 *  - `"theirs"` adopts the server value into local IDB.
 *
 * Either way the chosen value is queued as the final upsert when an un-pushed
 * local edit is still sitting in the mutation queue, so a stale queued write
 * can never silently override the user's decision. Returns true if a matching
 * conflict was found and resolved.
 */
export async function resolveMoneyConflict(
  key: string,
  choice: ConflictChoice,
): Promise<boolean> {
  const conflict = _pendingConflicts.get(key);
  if (!conflict) return false;

  const serverTable = CONFLICT_TABLE[conflict.entity];

  // The applied value: for "theirs" it is the server's proposed value; for
  // "mine" it is the record's *current* local value (which may have been edited
  // again while the prompt was open) — never the value captured at detection.
  const applyTo = async <T extends { updatedAt: number }>(
    table: Table<T, string>,
  ): Promise<number | null> => {
    const record = await table.get(conflict.id);
    if (!record) return null;
    const rec = record as unknown as Record<string, unknown>;
    const chosen =
      choice === "mine" ? (rec[conflict.field] as number) : conflict.serverValue;
    const updated: Record<string, unknown> = { ...rec };
    updated[conflict.field] = chosen;
    // Keep `updatedAt` monotonic so a resolution never moves the record's clock
    // backwards (which could let an older server snapshot win the next pull).
    // "mine" is a fresh local write that must out-rank both sides.
    updated.updatedAt =
      choice === "mine"
        ? Math.max(Date.now(), record.updatedAt + 1, conflict.serverUpdatedAt + 1)
        : Math.max(record.updatedAt, conflict.serverUpdatedAt);
    await table.put(updated as unknown as T);
    return chosen;
  };

  let chosen: number | null;
  if (conflict.entity === "expense") chosen = await applyTo(db.expenses);
  else if (conflict.entity === "ledger") chosen = await applyTo(db.ledgers);
  else chosen = await applyTo(db.payments);

  if (chosen === null) {
    // Record no longer exists (e.g. deleted) — just drop the stale conflict.
    _pendingConflicts.delete(key);
    _resolvedIntents.delete(key);
    _emitConflicts();
    return true;
  }

  // Every resolution enqueues a conflict-tagged corrective upsert of the chosen
  // value. This serves two purposes:
  //   1. Reconciliation — the chosen value is written last, so any stale queued
  //      upsert (which still carries the old local money value) cannot silently
  //      override the user's decision once it flushes, and "theirs" reasserts
  //      the agreed value on the server.
  //   2. Audit — it carries `conflict: { field, choice }` so the commit route
  //      emits exactly one `conflict.resolve.money` row per resolution (T-2.3.3),
  //      including "theirs" resolutions that would otherwise need no data write.
  await enqueueMutation(
    {
      table: serverTable,
      operation: "upsert",
      id: conflict.id,
      data: { [conflict.field]: chosen },
      idempotencyKey: makeIdempotencyKey(),
      conflict: { field: conflict.field, choice },
    },
    conflict.workspaceId,
  );

  // Remember the committed value so a pull that lands before the server
  // converges keeps it without re-opening the just-resolved conflict.
  _pendingConflicts.delete(key);
  _resolvedIntents.set(key, chosen);
  _emitConflicts();
  _notifySyncPull();
  return true;
}

// ── Idempotency key generation ──

let _counter = 0;

export function makeIdempotencyKey(): string {
  _counter += 1;
  return `${Date.now()}-${_counter}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── UUID generation (crypto-based, valid UUIDv4) ──

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function generateUUID(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for older environments
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 1
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * When a change is put in front of the user — rarely, and only when the
 * app cannot fix it itself and it might otherwise never reach the account.
 *
 *  - Refused by the server REJECT_LIMIT times (400/409/413/422, or a
 *    per-change "error" in a 200): it will not go as it is. Held, shown.
 *  - Still waiting after STUCK_AFTER_MS while online: shown, still retried.
 *
 * Offline, timeouts, 5xx, 429 and an expired sign-in are the network's or
 * the server's trouble, not the change's: retried quietly, without limit.
 * (MAX_MUTATION_ATTEMPTS is kept for older callers; it no longer stops retries.)
 */
export const REJECT_LIMIT = 3;
export const STUCK_AFTER_MS = 24 * 60 * 60 * 1000;
const PERMANENT_STATUSES = new Set([400, 409, 413, 422]);

export function isPermanentFailure(status?: number): boolean {
  return typeof status === "number" && PERMANENT_STATUSES.has(status);
}

export function isStuck(
  m: Pick<IDBMutation, "rejections" | "attempts" | "createdAt">,
  now = Date.now(),
  // Unknown counts as online: only a definite "offline" hides a stuck change.
  online = typeof navigator === "undefined" || navigator.onLine !== false,
): boolean {
  if ((m.rejections ?? 0) >= REJECT_LIMIT) return true;
  return online && (m.attempts ?? 0) > 0 && now - (m.createdAt ?? now) > STUCK_AFTER_MS;
}

/** Exponential backoff base (ms) — first retry waits 1s. */
const BACKOFF_BASE_MS = 1_000;
/** Cap for exponential backoff — matches acceptance criteria (≤ 30s). */
const BACKOFF_CAP_MS = 30_000;
/** Additional pseudorandom jitter (ms) to avoid thundering-herd retries. */
const BACKOFF_JITTER_MS = 500;

/**
 * Compute the next-retry delay for a mutation that has failed `attempts` times.
 * Uses exponential backoff (2^n) capped at BACKOFF_CAP_MS plus uniform jitter.
 * Exposed for reliability tests.
 */
export function computeBackoffDelay(attempts: number): number {
  const capped = Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_CAP_MS);
  const jitter = Math.floor(Math.random() * BACKOFF_JITTER_MS);
  return capped + jitter;
}

/**
 * Redact any monetary values / free-text from an error message before persisting
 * it on the mutation row. Keeps only the shape (name + numeric status code).
 */
function _redactPushError(err: unknown, status?: number): string {
  if (typeof status === "number") return `HTTP ${status}`;
  if (err instanceof Error) return err.name || "Error";
  return "unknown";
}

type NewMutation = Omit<IDBMutation, "localId" | "createdAt" | "workspaceId" | "attempts" | "nextRetryAt" | "lastError">;

function _isEncryptedPayload(data: Record<string, unknown> | undefined): boolean {
  return typeof data?.__enc === "string";
}

/**
 * Encrypt a mutation's payload at rest (when an encryption key is available).
 *
 * WebCrypto is asynchronous and escapes Dexie's transaction zone, so this must
 * run BEFORE opening a transaction. Awaiting it inside one (even via
 * `Dexie.waitFor`) strands the queue write outside the transaction: the
 * transaction then waits on that write until Dexie's 60s `waitFor` timeout,
 * rolls back the local change, and the orphaned write still reaches the queue.
 * Pass the result to `enqueueMutation`, which then only does Dexie work.
 */
export async function prepareMutation<T extends NewMutation>(mutation: T): Promise<T> {
  if (_isEncryptedPayload(mutation.data)) return mutation;
  if (!hasEncryptionKey() || !mutation.data || Object.keys(mutation.data).length === 0) return mutation;
  return { ...mutation, data: { __enc: await encryptJSON(mutation.data) } };
}

// ── Enqueue a mutation to IDB ──

/**
 * After this many consecutive push failures a mutation is considered
 * "dead-lettered" — it stays in the queue but is skipped by the drain
 * until the user takes an explicit action (retry / discard).
 * (No longer stops retries; kept as the threshold the sync tests use.)
 */
export const MAX_MUTATION_ATTEMPTS = 8;

/**
 * Queue a mutation. Inside a Dexie transaction, pass a mutation that already went
 * through `prepareMutation`: the queue write is then the only thing awaited, and
 * it is a Dexie promise (no native promise to lose the transaction zone on).
 */
export function enqueueMutation(
  mutation: NewMutation,
  workspaceId: string,
): Promise<void> {
  // Never evict queued mutations: each one is an unsynced user change, so dropping
  // any (e.g. during a large import or a long offline spell) is permanent data loss.

  syncLog("enqueue", `${mutation.table}:${mutation.operation} id=${mutation.id?.slice(0,8)}… key=${mutation.idempotencyKey}`);

  const write = (data: Record<string, unknown>) => {
    const queued = db.mutations.add({
      ...mutation,
      data,
      workspaceId,
      createdAt: Date.now(),
      attempts: 0,
      nextRetryAt: 0,
      lastError: null,
    });

    // Register Background Sync so the SW wakes us when connectivity returns
    if ("serviceWorker" in navigator && "SyncManager" in window) {
      navigator.serviceWorker.ready
        .then((reg) => (reg as unknown as { sync: { register: (tag: string) => Promise<void> } }).sync.register("mutation-push"))
        .catch(() => { /* Background Sync not supported or denied */ });
    }
    return queued.then(() => undefined);
  };

  // Callers outside a transaction may pass plaintext; only then is encrypting here safe.
  if (_isEncryptedPayload(mutation.data) || !hasEncryptionKey() || !mutation.data || Object.keys(mutation.data).length === 0) {
    return write(mutation.data);
  }
  return prepareMutation(mutation).then((prepared) => write(prepared.data));
}

// ── Pull changes from server into IDB ──

let _migrated = false;
const _pullInFlight = new Map<string, Promise<boolean>>();

export async function pullChanges(workspaceId?: string): Promise<boolean> {
  // Wait for cursor clear to finish before pulling
  await _initReady;

  const wid = workspaceId ?? getActiveWorkspaceId();
  if (!wid || !isAuthenticated()) {
    // No sync possible — resolve the gate so local-only recurring can proceed
    if (_firstPullResolve) { _firstPullResolve(); _firstPullResolve = null; }
    return false;
  }

  // Ensure migration has completed before pulling — prevents race where a
  // realtime/broadcast-triggered pull deletes temp- records before migration
  // can rescue them.
  if (!_migrated) {
    try { await _migrateStuckData(); _migrated = true; } catch { /* non-fatal */ }
  }

  // Dedup concurrent pulls per workspace
  const existing = _pullInFlight.get(wid);
  if (existing) return existing;

  const promise = (async () => {
    try {
      // Use stored cursor if available; only do full sync if no cursor exists.
      // This avoids re-fetching all data on every page load.
      const syncMeta = await db.syncMeta.get(wid);
      const useFullSync = !syncMeta?.cursor;
      if (!_firstPullDone) _firstPullDone = true;

      const params = new URLSearchParams({ workspaceId: wid });
      if (!useFullSync && syncMeta?.cursor) {
        params.set("since", syncMeta.cursor);
      }
      syncLog("pull", `Fetching changes for workspace=${wid.slice(0,8)}… since=${useFullSync ? "NONE (forced full sync)" : (syncMeta?.cursor ?? "NONE (no cursor)")}`);
      const res = await authFetch(`/api/sync/changes?${params}`, {
        // A full sync downloads the whole history, so it gets the longer budget.
        signal: netTimeout(useFullSync ? PULL_FULL_MS : PULL_MS),
      });
      // How far this device's clock runs ahead of the server's. Settings sync
      // compares device time with server time, so a fast clock must be noticed.
      const serverNow = Date.parse(res.headers?.get("date") ?? "");
      if (!Number.isNaN(serverNow)) _clockSkewMs = Date.now() - serverNow;
      if (!res.ok) {
        if (res.status === 403) {
          _notifyAccessDenied(wid);
          _recordFailure("pull", `HTTP 403`);
          return false;
        }
        syncErr("pull", `HTTP ${res.status} from /api/sync/changes`);
        try { syncErr("pull", await res.text()); } catch {}
        _recordFailure("pull", `HTTP ${res.status}`);
        return false;
      }

      const data = await res.json();
      const { cursor, changes } = data;

      // Every successful pull page counts, even no-op pages.
      _counters = { ..._counters, pullBatches: _counters.pullBatches + 1, lastPullAt: Date.now() };
      _emitCounters();

      const expCount = changes.expenses?.length ?? 0;
      const settCount = changes.settings ? 1 : 0;
      const ledCount = changes.businessLedgers?.length ?? 0;
      const payCount = changes.businessPayments?.length ?? 0;
      syncLog("pull", `Received: ${expCount} expenses, ${settCount} settings, ${ledCount} ledgers, ${payCount} payments, cursor=${cursor}, hasMore=${data.hasMore}`);

      // Skip if nothing changed
      if (expCount === 0 && settCount === 0 && ledCount === 0 && payCount === 0) {
        // A run of these is what the idle poll backs off on.
        _quietPulls += 1;
        // Still update cursor if server sent one
        if (cursor && cursor !== syncMeta?.cursor) {
          await db.syncMeta.put({ workspaceId: wid, cursor, lastSyncAt: Date.now() });
        }
        return true;
      }
      _quietPulls = 0;

      // Get pending mutation IDs to avoid overwriting optimistic changes
      const pendingMutations = await db.mutations
        .where("workspaceId").equals(wid).toArray();
      const pendingDeleteIds = new Set(
        pendingMutations.filter(m => m.operation === "delete" && m.id).map(m => m.id!)
      );
      // Records with an un-pushed local upsert — a differing server money value
      // for these is treated as a collision even if the server row looks newer.
      const pendingUpsertIds = new Set(
        pendingMutations.filter(m => m.operation === "upsert" && m.id).map(m => m.id!)
      );

      // Track whether we actually wrote something (skip _notifySyncPull if no real changes)
      let didWrite = false;
      // Money-field collisions detected this pull; reconciled after the tx commits.
      const moneyConflicts: MoneyConflict[] = [];
      const resolvedConflictKeys: string[] = [];

      // Pre-read existing settings to avoid redundant writes
      const existingSettings = changes.settings ? await db.settings.get(wid) : null;

      await db.transaction(
        "rw",
        [db.expenses, db.settings, db.ledgers, db.payments, db.syncMeta],
        async () => {
          // ── Expenses ──
          if (changes.expenses?.length) {
            // Batch-fetch all existing records for conflict detection (one query vs N)
            const incomingIds = changes.expenses
              .filter((r: Record<string, unknown>) => !r.deletedAt && !pendingDeleteIds.has(r.id as string))
              .map((r: Record<string, unknown>) => r.id as string);
            const existingMap = new Map(
              (await db.expenses.bulkGet(incomingIds))
                .filter(Boolean)
                .map((e) => [e!.id, e!])
            );

            let conflictCount = 0;
            for (const row of changes.expenses) {
              if (pendingDeleteIds.has(row.id)) continue;
              if (row.deletedAt) {
                await db.expenses.delete(row.id);
                resolvedConflictKeys.push(..._conflictKeysFor("expense", row.id));
              } else {
                const serverUpdatedAt = new Date(row.updatedAt).getTime();
                const existing = existingMap.get(row.id);
                if (existing && existing.updatedAt > serverUpdatedAt) {
                  conflictCount++;
                }
                const serverRecord: IDBExpense = {
                  id: row.id,
                  workspaceId: wid,
                  category: row.category,
                  amount: Number(row.amount),
                  currency: row.currency ?? undefined,
                  day: Number(row.day),
                  month: Number(row.month),
                  year: Number(row.year),
                  remark: row.remark ?? undefined,
                  isRecurring: row.isRecurring ?? false,
                  recurringId: row.recurringId ?? undefined,
                  createdAt: new Date(row.createdAt).getTime(),
                  updatedAt: serverUpdatedAt,
                  deletedAt: null,
                };
                const { merged, conflicts, resolvedKeys } = _mergePulledRecord(
                  "expense", wid, row.id, existing, serverRecord,
                  serverUpdatedAt, pendingUpsertIds.has(row.id),
                );
                if (conflicts.length) moneyConflicts.push(...conflicts);
                if (resolvedKeys.length) resolvedConflictKeys.push(...resolvedKeys);
                await db.expenses.put(merged);
              }
              didWrite = true;
            }
            if (conflictCount > 0) {
              _counters = { ..._counters, conflicts: _counters.conflicts + conflictCount };
              _emitCounters();
              if (_broadcastChannel) {
                _broadcastChannel.postMessage({ type: "sync-conflict", count: conflictCount });
              }
            }
          }

          // ── Settings ──
          if (changes.settings) {
            const s = changes.settings;
            const incoming = {
              workspaceId: wid,
              salary: Number(s.salary),
              currency: s.currency as string,
              categories: (s.categories as string[]) || [],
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
              notificationPrefs: s.notificationPrefs ?? undefined,
              wishlist: Array.isArray(s.wishlist) ? s.wishlist : [],
              essentialCategories: Array.isArray(s.essentialCategories) ? s.essentialCategories : null,
              updatedAt: new Date(s.updatedAt as string).getTime(),
            };
            // Only write if settings actually changed (avoids unnecessary
            // Dexie observable triggers → re-renders → onSyncPull loops)
            const hasPendingSettingsMutation = pendingMutations.some(
              m => m.table === "workspace_settings"
            );
            const settingsChanged = !existingSettings
              || existingSettings.salary !== incoming.salary
              || existingSettings.currency !== incoming.currency
              || existingSettings.updatedAt !== incoming.updatedAt
              || JSON.stringify(existingSettings.categories) !== JSON.stringify(incoming.categories)
              || JSON.stringify(existingSettings.categoryBudgets) !== JSON.stringify(incoming.categoryBudgets)
              || JSON.stringify(existingSettings.recurringExpenses) !== JSON.stringify(incoming.recurringExpenses)
              || JSON.stringify(existingSettings.monthlyBudgets) !== JSON.stringify(incoming.monthlyBudgets)
              || existingSettings.rolloverEnabled !== incoming.rolloverEnabled
              || existingSettings.businessMode !== incoming.businessMode
              || existingSettings.multiCurrencyEnabled !== incoming.multiCurrencyEnabled
              || JSON.stringify(existingSettings.notificationPrefs) !== JSON.stringify(incoming.notificationPrefs)
              || JSON.stringify(existingSettings.wishlist ?? []) !== JSON.stringify(incoming.wishlist)
              || JSON.stringify(existingSettings.essentialCategories ?? null) !== JSON.stringify(incoming.essentialCategories);
            if (hasPendingSettingsMutation) {
              // Local settings mutations are queued but not yet pushed — do not
              // overwrite IDB with potentially stale server data before the push.
              syncLog("pull", "Skipping settings write — pending settings mutation in queue");
            } else if (existingSettings && existingSettings.updatedAt > incoming.updatedAt) {
              // IDB is already newer than what the server sent (e.g. push failed
              // mid-cycle). Preserve local state and let onSyncPull re-push it.
              syncLog("pull", `Skipping settings write — IDB is newer (IDB=${existingSettings.updatedAt}, server=${incoming.updatedAt})`);
            } else if (settingsChanged) {
              syncLog("pull", "Settings changed — writing to IDB");
              const merged = existingSettings ? { ...existingSettings, ...incoming } : incoming;
              await db.settings.put(merged);
              didWrite = true;
            } else {
              syncLog("pull", "Settings unchanged — skipping IDB write");
            }
          }

          // ── Ledgers ──
          if (changes.businessLedgers?.length) {
            const incomingIds = changes.businessLedgers
              .filter((r: Record<string, unknown>) => !r.deletedAt && !pendingDeleteIds.has(r.id as string))
              .map((r: Record<string, unknown>) => r.id as string);
            const existingMap = new Map(
              (await db.ledgers.bulkGet(incomingIds))
                .filter(Boolean)
                .map((l) => [l!.id, l!])
            );
            for (const row of changes.businessLedgers) {
              if (pendingDeleteIds.has(row.id)) continue;
              if (row.deletedAt) {
                await db.ledgers.delete(row.id);
                resolvedConflictKeys.push(..._conflictKeysFor("ledger", row.id));
              } else {
                const serverUpdatedAt = new Date(row.updatedAt).getTime();
                const serverRecord: IDBLedger = {
                  id: row.id,
                  workspaceId: wid,
                  name: row.name,
                  expectedAmount: Number(row.expectedAmount),
                  currency: row.currency,
                  status: row.status,
                  dueDate: row.dueDate ? new Date(row.dueDate).toISOString() : undefined,
                  tags: row.tags || [],
                  notes: row.notes || "",
                  createdAt: new Date(row.createdAt).getTime(),
                  updatedAt: serverUpdatedAt,
                  deletedAt: null,
                };
                const { merged, conflicts, resolvedKeys } = _mergePulledRecord(
                  "ledger", wid, row.id, existingMap.get(row.id), serverRecord,
                  serverUpdatedAt, pendingUpsertIds.has(row.id),
                );
                if (conflicts.length) moneyConflicts.push(...conflicts);
                if (resolvedKeys.length) resolvedConflictKeys.push(...resolvedKeys);
                await db.ledgers.put(merged);
              }
              didWrite = true;
            }
          }

          // ── Payments ──
          if (changes.businessPayments?.length) {
            const incomingIds = changes.businessPayments
              .filter((r: Record<string, unknown>) => !r.deletedAt && !pendingDeleteIds.has(r.id as string))
              .map((r: Record<string, unknown>) => r.id as string);
            const existingMap = new Map(
              (await db.payments.bulkGet(incomingIds))
                .filter(Boolean)
                .map((p) => [p!.id, p!])
            );
            for (const row of changes.businessPayments) {
              if (pendingDeleteIds.has(row.id)) continue;
              if (row.deletedAt) {
                await db.payments.delete(row.id);
                resolvedConflictKeys.push(..._conflictKeysFor("payment", row.id));
              } else {
                const serverUpdatedAt = new Date(row.updatedAt).getTime();
                const serverRecord: IDBPayment = {
                  id: row.id,
                  workspaceId: wid,
                  ledgerId: row.ledgerId,
                  amount: Number(row.amount),
                  date: row.date,
                  method: row.method || undefined,
                  reference: row.reference || undefined,
                  notes: row.notes || undefined,
                  createdAt: new Date(row.createdAt).getTime(),
                  updatedAt: serverUpdatedAt,
                  deletedAt: null,
                };
                const { merged, conflicts, resolvedKeys } = _mergePulledRecord(
                  "payment", wid, row.id, existingMap.get(row.id), serverRecord,
                  serverUpdatedAt, pendingUpsertIds.has(row.id),
                );
                if (conflicts.length) moneyConflicts.push(...conflicts);
                if (resolvedKeys.length) resolvedConflictKeys.push(...resolvedKeys);
                await db.payments.put(merged);
              }
              didWrite = true;
            }
          }

          // ── Update cursor ──
          if (cursor) {
            await db.syncMeta.put({ workspaceId: wid, cursor, lastSyncAt: Date.now() });
          }
        }
      );

      // Reconcile money-field conflicts detected during the merge. Done after
      // the tx commits so listeners observe a consistent IDB state. Contested
      // local values are preserved above and stay until the user resolves them
      // via `resolveMoneyConflict`; converged conflicts are cleared.
      if (moneyConflicts.length || resolvedConflictKeys.length) {
        _reconcileConflicts(moneyConflicts, resolvedConflictKeys);
      }

      // Only notify subscribers if we actually wrote data — prevents
      // cascading re-renders and push-pull loops from no-op pulls.
      if (didWrite) {
        syncLog("pull", "Data changed — notifying subscribers");
        _notifySyncPull();
      } else {
        syncLog("pull", "No data changes — skipping notification");
      }

      // If server indicated more data is available, pull again — but only when
      // the cursor advanced, so a stuck cursor can never cause an endless loop.
      if (data.hasMore && cursor && cursor !== syncMeta?.cursor) {
        // Release the inflight lock first so the recursive call can proceed
        _pullInFlight.delete(wid);
        await pullChanges(wid);
      }

      return true;
    } catch (err) {
      const log = isNetworkBlip(err) ? syncWarn : syncErr;
      log("pull", "Exception in pullChanges:", err);
      _recordFailure("pull", err instanceof Error ? err.name : "exception");
      return false;
    }
  })();

  _pullInFlight.set(wid, promise);
  try {
    return await promise;
  } finally {
    _pullInFlight.delete(wid);
    // Resolve the first-pull gate so recurring instantiation can proceed
    if (_firstPullResolve) { _firstPullResolve(); _firstPullResolve = null; }
  }
}

// ── Push pending mutations to server ──

let _pushInFlight = false;

export async function pushMutations(workspaceId?: string): Promise<number> {
  const wid = workspaceId ?? getActiveWorkspaceId();
  if (!wid || !isAuthenticated()) return 0;

  // Mutex: prevent concurrent pushes (dedup from trySyncPush + _doSync overlap)
  if (_pushInFlight) return 0;
  _pushInFlight = true;

  try {
    const allMutations = await db.mutations
      .where("workspaceId").equals(wid)
      .sortBy("localId");
    if (allMutations.length === 0) return 0;

    // Backfill retry metadata on legacy rows that pre-date Dexie v4 (belt-and-
    // braces — the v4 upgrade also does this).
    for (const m of allMutations) {
      if (typeof m.attempts !== "number") m.attempts = 0;
      if (typeof m.nextRetryAt !== "number") m.nextRetryAt = 0;
      if (typeof m.lastError === "undefined") m.lastError = null;
    }

    // Purge mutations the server will always reject (non-UUID id, or a delete with
    // no target) — one of them would otherwise fail the whole batch of 100.
    const isUnsendable = (m: IDBMutation) =>
      (m.id ? !UUID_RE.test(m.id) : m.operation === "delete" && m.table !== "workspace_settings");
    const invalidMutations = allMutations.filter(isUnsendable);
    if (invalidMutations.length > 0) {
      syncWarn("push", `Purging ${invalidMutations.length} unsendable mutations`);
      await db.mutations.bulkDelete(invalidMutations.map(m => m.localId!).filter(Boolean));
    }

    const now = Date.now();
    // Ordered scan: a held mutation (backoff, or refused REJECT_LIMIT times)
    // blocks every later mutation for the same record, so a newer edit is never
    // sent ahead of an older one (the older one would land last and win).
    const recordKey = (m: IDBMutation) =>
      m.table === "workspace_settings" ? "workspace_settings" : `${m.table}:${m.id ?? ""}`;
    const blocked = new Set<string>();
    const eligible: IDBMutation[] = [];
    for (const m of allMutations) { // already sorted by localId
      if (isUnsendable(m)) continue;
      const k = recordKey(m);
      const ledgerId = m.table === "business_payments" && typeof m.data?.ledgerId === "string" ? m.data.ledgerId : null;
      // Refused by the server REJECT_LIMIT times — held until the user
      // retries it. Anything else keeps retrying, without limit.
      // Backoff — not yet time to retry.
      const held = (m.rejections ?? 0) >= REJECT_LIMIT || (m.nextRetryAt ?? 0) > now;
      if (held || blocked.has(k) || (ledgerId && blocked.has(`business_ledgers:${ledgerId}`))) {
        blocked.add(k);
        continue;
      }
      eligible.push(m);
    }
    if (eligible.length === 0) {
      // Nothing to drain right now — but if we deferred any items, schedule
      // the next drain at the earliest nextRetryAt so we don't wait for the
      // slow-poll tick.
      const deferred = allMutations.filter(m =>
        (m.rejections ?? 0) < REJECT_LIMIT && (m.nextRetryAt ?? 0) > now
      );
      if (deferred.length > 0) {
        const earliest = Math.min(...deferred.map(m => m.nextRetryAt ?? 0));
        _scheduleRetryDrain(earliest - now);
      }
      return 0;
    }

    // Queued changes may be stored encrypted. The key lives in sessionStorage,
    // so after a sign-out/in or in a new tab it is briefly missing. Never send
    // a change we cannot decrypt: the server would apply it as an empty update,
    // acknowledge it, and the client would delete the only copy of the edit.
    const isEncrypted = (m: IDBMutation) => typeof m.data?.__enc === "string";
    if (eligible.some(isEncrypted) && !hasEncryptionKey()) {
      try {
        const res = await authFetch("/api/auth/encryption-key");
        if (res.ok) {
          const { key } = await res.json();
          if (key) storeEncryptionKey(key);
        }
      } catch {
        // Offline or failed: the encrypted changes simply stay queued.
      }
    }
    const mutations: IDBMutation[] = [];
    const heldBack = new Set<string>();
    for (const m of eligible) {
      const k = recordKey(m);
      if (heldBack.has(k)) continue; // keep order within a record
      if (isEncrypted(m)) {
        try {
          const plain = await decryptJSON<Record<string, unknown>>(m.data!.__enc as string);
          if (plain === null || typeof plain !== "object") throw new Error("not an object");
          mutations.push({ ...m, data: plain });
        } catch {
          syncWarn("push", `Cannot decrypt mutation ${m.idempotencyKey} yet — keeping it queued`);
          heldBack.add(k);
        }
      } else {
        mutations.push(m);
      }
    }
    if (mutations.length === 0) return 0;

    syncLog("push", `Pushing ${mutations.length} mutations for workspace=${wid.slice(0,8)}…`);

    let applied = 0;

    /** Decrypt, post, and time one batch. */
    const post = async (batch: IDBMutation[]): Promise<Response> => {
      // Changes were decrypted before batching (see above).
      const decryptedBatch = batch;
      const payload = {
        workspaceId: wid,
        mutations: decryptedBatch.map(m => ({
          table: m.table,
          operation: m.operation,
          id: m.id,
          data: m.data,
          idempotencyKey: m.idempotencyKey,
          ...(m.conflict ? { conflict: m.conflict } : {}),
        })),
      };
      const pushStart = Date.now();
      const res = await authFetch("/api/sync/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: netTimeout(PUSH_MS),
      });
      // Update rolling RTT average for adaptive echo suppression
      const rtt = Date.now() - pushStart;
      _measuredRtt = _measuredRtt > 0 ? _measuredRtt * 0.7 + rtt * 0.3 : rtt;
      return res;
    };

    /**
     * Settle a 200 response: delete what the server took, record what it
     * refused (with its reason), and leave what it did not answer for a
     * plain retry. Returns false if anything failed.
     */
    const settle = async (batch: IDBMutation[], res: Response): Promise<boolean> => {
      const body: unknown = await res.json();
      const results = typeof body === "object" && body !== null && "results" in body
        && Array.isArray(body.results) ? body.results : [];
      const acknowledgements = new Map<string, string[]>();
      const reasons = new Map<string, string>();
      for (const result of results) {
        if (typeof result !== "object" || result === null ||
            typeof result.idempotencyKey !== "string" || typeof result.status !== "string") continue;
        const statuses = acknowledgements.get(result.idempotencyKey) ?? [];
        statuses.push(result.status);
        acknowledgements.set(result.idempotencyKey, statuses);
        if (result.status === "error") {
          reasons.set(result.idempotencyKey, typeof result.error === "string" ? result.error : "");
        }
      }
      const succeeded = batch.filter(m => {
        const statuses = acknowledgements.get(m.idempotencyKey);
        return statuses?.length === 1 && (statuses[0] === "applied" || statuses[0] === "skipped");
      });
      const succeededKeys = new Set(succeeded.map(m => m.idempotencyKey));
      const processedLocalIds = succeeded.map(m => m.localId!).filter(Boolean);
      if (processedLocalIds.length > 0) {
        await db.mutations.bulkDelete(processedLocalIds);
      }
      applied += succeeded.length;
      _counters = { ..._counters, pushBatches: _counters.pushBatches + 1, lastPushAt: Date.now() };
      _emitCounters();
      const rejected = batch.filter(m => !succeededKeys.has(m.idempotencyKey) && reasons.has(m.idempotencyKey));
      const unanswered = batch.filter(m => !succeededKeys.has(m.idempotencyKey) && !reasons.has(m.idempotencyKey));
      if (rejected.length === 0 && unanswered.length === 0) return true;
      syncErr("push", `${rejected.length + unanswered.length} mutations were rejected or not acknowledged`);
      _recordFailure("push", "Mutation rejected or not acknowledged");
      const error = new Error("Mutation rejected or not acknowledged");
      error.name = "SyncResultError";
      if (rejected.length) await _recordBatchFailure(rejected, undefined, error, reasons);
      if (unanswered.length) await _recordBatchFailure(unanswered, undefined, error);
      return false;
    };

    for (let i = 0; i < mutations.length; i += 100) {
      const batch = mutations.slice(i, i + 100);
      try {
        syncLog("push", `Sending batch ${i/100 + 1}: ${batch.length} mutations`, batch.map(m => `${m.table}:${m.operation}:${m.id?.slice(0,8)}`));
        const res = await post(batch);
        if (res.ok) {
          if (!(await settle(batch, res))) break;
          continue;
        }
        const bodyText = await res.text().catch(() => "");
        syncErr("push", `HTTP ${res.status} from /api/sync/commit:`, bodyText);
        _recordFailure("push", `HTTP ${res.status}`);
        if (res.status === 403) {
          _notifyAccessDenied(wid);
          break;
        }
        if (isPermanentFailure(res.status) && batch.length > 1) {
          // One malformed change fails the whole request. Send them one at a
          // time, once, so only the bad one is held back and the rest go.
          syncWarn("push", `Batch of ${batch.length} rejected (HTTP ${res.status}) — isolating`);
          // A record whose earlier change failed here keeps its later changes
          // back too (same ordering rule as above).
          const failedKeys = new Set<string>();
          for (const m of batch) {
            const k = recordKey(m);
            if (failedKeys.has(k)) continue;
            try {
              const one = await post([m]);
              if (one.ok) {
                if (!(await settle([m], one))) failedKeys.add(k);
              } else {
                failedKeys.add(k);
                await _recordBatchFailure([m], one.status);
              }
            } catch (err) {
              failedKeys.add(k);
              await _recordBatchFailure([m], undefined, err);
            }
          }
          break;
        }
        // 400/409/413/422 = this change as sent will not be accepted: counts
        // toward REJECT_LIMIT. 401 = needs token refresh (authFetch already
        // retried). 408/429/5xx = the server's trouble, not the change's:
        // retry with backoff, without limit.
        await _recordBatchFailure(batch, res.status);
        break;
      } catch (err) {
        const log = isNetworkBlip(err) ? syncWarn : syncErr;
        log("push", "Network error during push:", err);
        _recordFailure("push", err instanceof Error ? err.name : "network");
        await _recordBatchFailure(batch, undefined, err);
        break; // Network error — stop, retry later (mutations stay in queue)
      }
    }
    syncLog("push", `Push complete: ${applied} applied, ${mutations.length - applied} remaining`);
    return applied;
  } finally {
    _pushInFlight = false;
  }
}

// ── Immediate push attempt (non-blocking) ──

export function trySyncPush(workspaceId?: string, showSpinner = false) {
  if (!navigator.onLine) { syncWarn("push", "Offline, skipping push"); return; }
  _lastMutationAt = Date.now();
  _schedulePoll(); // Switch to fast polling
  if (showSpinner) _setSyncPhase("syncing");
  pushMutations(workspaceId).then(async (applied) => {
    await pullChanges(workspaceId);
    const wid = workspaceId ?? getActiveWorkspaceId();
    if (wid && applied > 0) _broadcastSyncEvent(wid);
    if (showSpinner) _setSyncPhase("idle");
  }).catch((err) => {
    syncErr("push", "trySyncPush error:", err);
    _setSyncPhase("error");
  });
}

// ── Dead-letter queue (Sprint 2.2 / T-2.2.4) ──

const _deadLetterListeners = new Set<() => void>();

function _notifyDeadLetterChange() {
  _deadLetterListeners.forEach((fn) => {
    try { fn(); } catch { /* listener errors are non-fatal */ }
  });
}

/** Subscribe to dead-letter queue changes (promotion, retry, discard). */
export function onDeadLetterChange(fn: () => void): () => void {
  _deadLetterListeners.add(fn);
  return () => { _deadLetterListeners.delete(fn); };
}

/**
 * List mutations that have exhausted their retry budget and are awaiting
 * user action. Filters by workspace so per-tenant UI stays clean.
 */
export async function getDeadLetterMutations(workspaceId?: string): Promise<IDBMutation[]> {
  const wid = workspaceId ?? getActiveWorkspaceId();
  if (!wid) return [];
  const all = await db.mutations.where("workspaceId").equals(wid).toArray();
  const now = Date.now();
  return all.filter(m => isStuck(m, now));
}

/**
 * Reset a dead-lettered mutation so the next drain picks it up.
 * Clears attempts, nextRetryAt, and lastError; returns true on success.
 */
export async function retryDeadLetter(localId: number): Promise<boolean> {
  const mutation = await db.mutations.get(localId);
  if (!mutation) return false;
  await db.mutations.update(localId, {
    attempts: 0,
    rejections: 0,
    nextRetryAt: 0,
    lastError: null,
  });
  _notifyDeadLetterChange();
  // Log to server audit trail (best-effort — never blocks the UI).
  _auditDeadLetterAction(mutation.workspaceId, "retry", mutation).catch(() => {});
  // Kick a drain now so the user sees immediate progress.
  trySyncPush(mutation.workspaceId);
  return true;
}

/**
 * Remove a dead-lettered mutation from the queue. Returns the removed
 * mutation so the caller can offer an "Undo" that re-enqueues it.
 */
export async function discardDeadLetter(localId: number): Promise<IDBMutation | null> {
  const mutation = await db.mutations.get(localId);
  if (!mutation) return null;
  await db.mutations.delete(localId);
  _notifyDeadLetterChange();
  _auditDeadLetterAction(mutation.workspaceId, "discard", mutation).catch(() => {});
  return mutation;
}

/**
 * Restore a previously-discarded mutation. Used to implement the "Undo"
 * affordance on the discard action. Preserves attempts=0 so the drain
 * retries it immediately.
 */
export async function restoreDiscardedMutation(mutation: IDBMutation): Promise<void> {
  // Strip localId so Dexie assigns a fresh auto-increment key.
  const { localId: _drop, ...rest } = mutation;
  void _drop;
  await db.mutations.add({
    ...rest,
    attempts: 0,
    rejections: 0,
    nextRetryAt: 0,
    lastError: null,
  });
  _notifyDeadLetterChange();
  trySyncPush(mutation.workspaceId);
}

async function _auditDeadLetterAction(
  workspaceId: string,
  action: "retry" | "discard",
  mutation: IDBMutation,
): Promise<void> {
  try {
    // Redacted payload — never sends `data` (may contain amounts / notes).
    await authFetch("/api/audit/sync-dead-letter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        action,
        mutationSummary: {
          table: mutation.table,
          operation: mutation.operation,
          idempotencyKey: mutation.idempotencyKey,
          attempts: mutation.attempts ?? 0,
          lastError: mutation.lastError ?? null,
        },
      }),
      signal: netTimeout(AUDIT_MS),
    });
  } catch {
    // Non-fatal — audit endpoint is best-effort.
  }
}

// ── Retry-drain scheduling (Sprint 2.2 / T-2.2.2) ──

let _retryDrainTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Persist a batch failure: bump `attempts`, compute exponential backoff with
 * jitter, and persist `lastError`. Refusals count toward REJECT_LIMIT; mutations that reach it
 * threshold surface via `onDeadLetterChange`.
 */
async function _recordBatchFailure(
  batch: IDBMutation[],
  status?: number,
  err?: unknown,
  reasons?: Map<string, string>,
): Promise<void> {
  const now = Date.now();
  const redacted = _redactPushError(err, status);
  let deadLetterPromoted = false;
  const firstRejections: { m: IDBMutation; reason: string }[] = [];
  await db.transaction("rw", db.mutations, async () => {
    for (const m of batch) {
      if (!m.localId) continue;
      const reason = reasons?.get(m.idempotencyKey);
      const permanent = reason !== undefined || isPermanentFailure(status);
      const attempts = (m.attempts ?? 0) + 1;
      const rejections = (m.rejections ?? 0) + (permanent ? 1 : 0);
      if (permanent && rejections === 1) firstRejections.push({ m, reason: reason || redacted });
      if (permanent && rejections === REJECT_LIMIT) deadLetterPromoted = true;
      await db.mutations.update(m.localId, {
        attempts,
        rejections,
        nextRetryAt: now + computeBackoffDelay(attempts),
        // The server's own reason is a short fixed phrase ("Ledger not found
        // in workspace") — never a value from the request — so it is kept.
        lastError: reason === undefined ? redacted : reason ? `Rejected: ${reason.slice(0, 80)}` : "Rejected",
      });
    }
  });
  // A refusal is almost always a bug; the developer hears about it the
  // first time, with what kind of change and why — never its contents.
  for (const { m, reason } of firstRejections) {
    try {
      Sentry.captureMessage("sync.mutation.rejected", {
        level: "warning",
        tags: { table: m.table, operation: m.operation, status: status ? String(status) : "result" },
        extra: { reason },
        fingerprint: ["sync.mutation.rejected", m.table, m.operation, reason],
      });
    } catch { /* reporting must never break sync */ }
  }
  if (deadLetterPromoted) _notifyDeadLetterChange();

  // Schedule a targeted retry so we don't wait for the slow-poll tick.
  const earliestDelay = computeBackoffDelay(1); // conservative — actual per-row values persisted above
  _scheduleRetryDrain(earliestDelay);
}

function _scheduleRetryDrain(delayMs: number): void {
  if (_retryDrainTimeout) { clearTimeout(_retryDrainTimeout); _retryDrainTimeout = null; }
  const wait = Math.max(0, Math.min(delayMs, BACKOFF_CAP_MS + BACKOFF_JITTER_MS));
  _retryDrainTimeout = setTimeout(() => {
    _retryDrainTimeout = null;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    trySyncPush();
  }, wait);
  // In Node (Jest) allow the process to exit even while this timer is
  // pending. Browsers have no `.unref()` on the timer handle, hence the
  // defensive optional chain.
  const handle = _retryDrainTimeout as unknown as { unref?: () => void };
  handle?.unref?.();
}

// ── Sync engine lifecycle ──

let _syncTimeout: ReturnType<typeof setTimeout> | null = null;
let _onlineHandler: (() => void) | null = null;
let _visibilityHandler: (() => void) | null = null;
let _realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let _broadcastChannel: BroadcastChannel | null = null;
let _unsubAuth: (() => void) | null = null;
let _started = false;
let _currentWid: string | null = null;
let _lastMutationAt = 0;

const FAST_POLL_MS = 3_000;    // 3s after recent mutations
const SLOW_POLL_MS = 10_000;   // 10s for the first quiet poll
const IDLE_MAX_MS = 120_000;   // and no slower than this once nothing is happening
const MAX_BACKOFF_MS = 60_000; // max 60s between retries on error
const FAST_POLL_WINDOW = 120_000; // fast-poll for 2 minutes after last mutation

let _measuredRtt = 0; // Rolling average of push RTT in ms (used for adaptive polling)
/** True while the Supabase broadcast channel is subscribed; polling relaxes. */
let _realtimeLive = false;
let _consecutiveErrors = 0;

// ── Realtime channel setup (auth-aware, can be called multiple times) ──

function _setupRealtimeChannel(wid: string | null) {
  if (_realtimeChannel) {
    supabase.removeChannel(_realtimeChannel);
    _realtimeChannel = null;
  }
  _realtimeLive = false;
  if (!wid) return;

  syncLog("realtime", `Setting up Supabase channel for workspace=${wid.slice(0,8)}…`);
  // postgres_changes listeners removed: RLS (deny-all for anon) blocks them.
  // Cross-device sync is covered by explicit broadcast sent after every push
  // (see _broadcastSyncEvent) plus adaptive polling (3 s fast / 10 s idle).
  _realtimeChannel = supabase
    .channel(`sync-${wid}`)
    .on("broadcast", { event: "sync" }, () => {
      syncLog("realtime", "Received broadcast sync event → pulling");
      _wakePoll();
      _coalescedPull(wid);
    })
    .subscribe((status) => {
      syncLog("realtime", `Supabase channel status: ${status}`);
      const wasLive = _realtimeLive;
      _realtimeLive = status === "SUBSCRIBED";
      // Dropped (over the plan's connection limit, network, sleep): the next
      // poll is back on the fast schedule, and a quiet streak starts over.
      if (wasLive && !_realtimeLive) _wakePoll();
    });
}

/**
 * One pull per burst of broadcasts, not one per broadcast.
 *
 * Another phone pushing ten edits sends ten broadcasts; each used to start
 * a pull, so one person's burst became ten reads of the database. The
 * channel is also a public Supabase broadcast channel: anyone who learned a
 * workspace id could send "sync" as fast as they liked and make every
 * device in it pull at that rate. Now the first broadcast pulls at once,
 * anything else inside the window is folded into a single trailing pull.
 */
const BROADCAST_PULL_WINDOW_MS = 2_000;
let _lastBroadcastPullAt = 0;
let _trailingPull: ReturnType<typeof setTimeout> | null = null;

export function _coalescedPull(wid: string, now: number = Date.now()) {
  const wait = _lastBroadcastPullAt + BROADCAST_PULL_WINDOW_MS - now;
  if (wait <= 0) {
    _lastBroadcastPullAt = now;
    void pullChanges(wid);
    return;
  }
  if (_trailingPull) return;
  _trailingPull = setTimeout(() => {
    _trailingPull = null;
    _lastBroadcastPullAt = Date.now();
    void pullChanges(wid);
  }, wait);
}

// ── Broadcast to other devices/tabs after a successful push ──

function _broadcastSyncEvent(wid: string) {
  // Supabase Broadcast — cross-device notification
  if (_realtimeChannel) {
    syncLog("broadcast", `Sending Supabase broadcast for workspace=${wid.slice(0,8)}…`);
    _realtimeChannel.send({
      type: "broadcast",
      event: "sync",
      payload: { workspaceId: wid },
    }).then(() => syncLog("broadcast", "Supabase broadcast sent OK"))
      .catch((err: unknown) => syncErr("broadcast", "Supabase broadcast failed:", err));
  }
  // BroadcastChannel API — cross-tab notification (same browser)
  if (_broadcastChannel) {
    _broadcastChannel.postMessage({ type: "sync", workspaceId: wid });
  }
}

// ── Adaptive polling (fast after mutations, slow when idle) ──

/**
 * How long to wait before the next poll.
 *
 * Three inputs, in order of precedence: a recent mutation holds the fast
 * poll; a run of polls that came back with nothing stretches it; errors
 * stretch it further. Pure, so the schedule can be read without waiting
 * out two minutes of real time.
 */
export function nextPollDelay(
  sinceLastMutation: number,
  quietPulls: number,
  consecutiveErrors: number,
  realtimeLive = false,
): number {
  let delay = FAST_POLL_MS;
  // The fast poll exists to see another phone's change within seconds. When
  // the realtime channel is up, that phone broadcasts after every push and
  // this one pulls on hearing it, so polling every 3 s only re-asked the
  // server "anything new?" ~40 times per logging session — most of every
  // user's requests, and most of the plan's invocation allowance.
  if (sinceLastMutation >= FAST_POLL_WINDOW || realtimeLive) {
    // 10s, 20s, 40s, 80s, then 120s for as long as nothing comes back.
    delay = Math.min(SLOW_POLL_MS * 2 ** Math.min(quietPulls, 4), IDLE_MAX_MS);
  }
  if (consecutiveErrors > 0) {
    // Never shorter than the delay we already settled on: an error is not a
    // reason to ask more often, and the idle poll can now stretch past the
    // error cap on its own.
    const backoff = Math.min(delay * 2 ** consecutiveErrors, MAX_BACKOFF_MS);
    delay = Math.max(delay, backoff);
  }
  return delay;
}

function _schedulePoll() {
  if (_syncTimeout) { clearTimeout(_syncTimeout); _syncTimeout = null; }
  const delay = nextPollDelay(Date.now() - _lastMutationAt, _quietPulls, _consecutiveErrors, _realtimeLive);
  _syncTimeout = setTimeout(async () => {
    try {
      if (document.visibilityState === "visible" && navigator.onLine) {
        await _doSync();
        _consecutiveErrors = 0;
      }
    } catch {
      _consecutiveErrors++;
    } finally {
      // Always reschedule — even if _doSync throws, polling must continue
      _schedulePoll();
    }
  }, delay);
}

async function _doSync() {
  // Wait for cursor clear to finish before any sync work
  await _initReady;

  const wid = getActiveWorkspaceId();
  if (!wid || !isAuthenticated()) {
    syncLog("doSync", `Skipped: wid=${wid ? wid.slice(0,8)+'…' : 'null'} authenticated=${isAuthenticated()}`);
    return;
  }

  // The backstop around the whole cycle. The timer is cleared in `finally`:
  // a poll runs every few seconds, and a timer left pending for each one
  // means dozens of live 60s timers at a time, every one of them still due
  // to reject a race that settled long ago.
  const ms = scaled(MASTER_MS);
  let masterTimer: ReturnType<typeof setTimeout> | undefined;
  const masterTimeout = new Promise<never>((_, reject) => {
    masterTimer = setTimeout(
      () => reject(new Error(`Sync master timeout (${Math.round(ms / 1000)}s)`)),
      ms,
    );
  });

  try {
    await Promise.race([
      (async () => {
        if (!_migrated) {
          syncLog("migrate", "Running one-time migration…");
          await _migrateStuckData();
          _migrated = true;
          syncLog("migrate", "Migration complete");
        }
        await pushMutations(wid);
        await pullChanges(wid);
        _setSyncPhase("idle");
      })(),
      masterTimeout,
    ]);
  } catch (err) {
    syncErr("doSync", "Exception:", err);
    _setSyncPhase("error");
  } finally {
    if (masterTimer) clearTimeout(masterTimer);
  }
}

// ── One-time migration: rescue temp- records and purge invalid mutations ──

async function _migrateStuckData() {
  try {
    // 1. Migrate temp- expenses to proper UUIDs and re-enqueue for sync
    const tempExpenses = await db.expenses.filter(e => e.id.startsWith("temp-")).toArray();
    for (const exp of tempExpenses) {
      const newId = generateUUID();
      await db.expenses.put({ ...exp, id: newId });
      await db.expenses.delete(exp.id);
      await db.mutations.add({
        table: "expenses",
        operation: "upsert",
        id: newId,
        data: {
          category: exp.category,
          amount: exp.amount,
          currency: exp.currency || null,
          day: exp.day,
          month: exp.month,
          year: exp.year,
          remark: exp.remark || null,
          isRecurring: exp.isRecurring ?? false,
          recurringId: exp.recurringId || null,
        },
        idempotencyKey: makeIdempotencyKey(),
        workspaceId: exp.workspaceId,
        createdAt: Date.now(),
        attempts: 0,
        nextRetryAt: 0,
        lastError: null,
      });
    }

    // 2. Migrate temp- ledgers
    const tempLedgers = await db.ledgers.filter(l => l.id.startsWith("temp-")).toArray();
    for (const led of tempLedgers) {
      const newId = generateUUID();
      await db.ledgers.put({ ...led, id: newId });
      await db.ledgers.delete(led.id);
      await db.mutations.add({
        table: "business_ledgers",
        operation: "upsert",
        id: newId,
        data: {
          name: led.name,
          expectedAmount: led.expectedAmount,
          currency: led.currency,
          status: led.status,
          dueDate: led.dueDate || null,
          tags: led.tags,
          notes: led.notes,
        },
        idempotencyKey: makeIdempotencyKey(),
        workspaceId: led.workspaceId,
        createdAt: Date.now(),
        attempts: 0,
        nextRetryAt: 0,
        lastError: null,
      });
    }

    // 3. Migrate temp- payments
    const tempPayments = await db.payments.filter(p => p.id.startsWith("temp-")).toArray();
    for (const pay of tempPayments) {
      const newId = generateUUID();
      await db.payments.put({ ...pay, id: newId });
      await db.payments.delete(pay.id);
      await db.mutations.add({
        table: "business_payments",
        operation: "upsert",
        id: newId,
        data: {
          ledgerId: pay.ledgerId,
          amount: pay.amount,
          date: pay.date,
          method: pay.method || null,
          reference: pay.reference || null,
          notes: pay.notes || null,
        },
        idempotencyKey: makeIdempotencyKey(),
        workspaceId: pay.workspaceId,
        createdAt: Date.now(),
        attempts: 0,
        nextRetryAt: 0,
        lastError: null,
      });
    }

    // 4. Purge all remaining mutations with non-UUID ids (stale, will always fail)
    const allMutations = await db.mutations.toArray();
    const toDelete = allMutations
      .filter(m => m.id && !UUID_RE.test(m.id))
      .map(m => m.localId!)
      .filter(Boolean);
    if (toDelete.length > 0) {
      await db.mutations.bulkDelete(toDelete);
    }
  } catch {
    // Non-fatal — pushMutations also filters invalid mutations as defense in depth
  }
}

// Promise gate: no sync operations proceed until init is done.
let _initReady: Promise<void> = Promise.resolve();

// One-time repair switch: clear stale cursors created before the
// pagination/cursor fix so clients perform a full pull once.
const CURSOR_REPAIR_KEY = "expenstream-sync-cursor-repair-v1";

// Flag: first pull for each workspace always does a full sync (ignores cursor)
let _firstPullDone = false;

// Promise gate: resolves after the first pullChanges completes (or if user is offline/unauthenticated)
let _firstPullResolve: (() => void) | null = null;
let _firstPullPromise: Promise<void> = new Promise((r) => { _firstPullResolve = r; });

/** Wait until the initial sync pull has completed. Resolves immediately if already done. */
export function waitForFirstPull(): Promise<void> {
  return _firstPullPromise;
}

export function startSyncEngine() {
  if (typeof window === "undefined" || _started) return;
  _started = true;

  syncLog("init", "Starting sync engine…");

  // Init gate — migrate legacy data before any pull can run.
  // Cursor clear is NOT needed: pullChanges ignores stored cursor on first pull.
  _initReady = (async () => {
    try {
      await migrateFromLocalStorage();

      // Force a single full sync after deploying the cursor-safety fix.
      if (typeof localStorage !== "undefined" && localStorage.getItem(CURSOR_REPAIR_KEY) !== "1") {
        await db.syncMeta.clear();
        localStorage.setItem(CURSOR_REPAIR_KEY, "1");
        syncLog("init", "Applied one-time cursor repair: cleared sync cursors for full re-pull");
      }
    } catch {
      // Non-fatal
    }
  })();

  // Set up event handlers — they can fire at any time, but _doSync / pullChanges
  // will await _initReady before doing real work, so the cursor is always clear.
  _onlineHandler = () => { _wakePoll(); _doSync(); };
  window.addEventListener("online", _onlineHandler);

  // Listen for Background Sync push requests from the SW
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type === "SYNC_PUSH_REQUESTED") {
        syncLog("bgSync", "SW requested mutation push after reconnect");
        _doSync();
      }
    });
  }

  _visibilityHandler = () => {
    if (document.visibilityState === "visible") { _wakePoll(); _doSync(); }
  };
  document.addEventListener("visibilitychange", _visibilityHandler);

  if (typeof BroadcastChannel !== "undefined") {
    _broadcastChannel = new BroadcastChannel("expenstream-sync");
    _broadcastChannel.onmessage = (event) => {
      if (event.data?.type === "sync") { _wakePoll(); pullChanges(event.data.workspaceId); }
    };
  }

  _currentWid = getActiveWorkspaceId();
  _unsubAuth = subscribeAuth(() => {
    const newWid = getActiveWorkspaceId();
    if (newWid !== _currentWid) {
      // A new account signed in: the first-pull gate and the pull time belong
      // to the previous (possibly signed-out) session. Re-arm them so recurring
      // logging and roll-over wait for this account's data. Not for sign-out
      // (newWid null): a signed-out pull would resolve the gate at once.
      if (newWid) {
        _firstPullDone = false;
        _firstPullPromise = new Promise((r) => { _firstPullResolve = r; });
        _counters = { ..._counters, lastPullAt: 0 };
        _emitCounters();
      }
      _currentWid = newWid;
      _wakePoll();
      _setupRealtimeChannel(newWid);
      if (newWid) _doSync();
    }
  });

  _setupRealtimeChannel(_currentWid);

  // Kick off first sync after cursor clear completes, then start polling
  _initReady.then(() => _doSync()).finally(() => _schedulePoll());
}

export function stopSyncEngine() {
  if (_syncTimeout) { clearTimeout(_syncTimeout); _syncTimeout = null; }
  if (_retryDrainTimeout) { clearTimeout(_retryDrainTimeout); _retryDrainTimeout = null; }
  if (_onlineHandler) { window.removeEventListener("online", _onlineHandler); _onlineHandler = null; }
  if (_visibilityHandler) { document.removeEventListener("visibilitychange", _visibilityHandler); _visibilityHandler = null; }
  if (_realtimeChannel) { supabase.removeChannel(_realtimeChannel); _realtimeChannel = null; }
  if (_broadcastChannel) { _broadcastChannel.close(); _broadcastChannel = null; }
  if (_unsubAuth) { _unsubAuth(); _unsubAuth = null; }
  _started = false;
  _currentWid = null;
  _migrated = false;
  _quietPulls = 0;
  _pushInFlight = false;
  _firstPullDone = false;
  _firstPullResolve = null;
  _firstPullPromise = new Promise((r) => { _firstPullResolve = r; });
  _initReady = Promise.resolve();
  _setSyncPhase("idle");
  _counters = _emptyCounters();
  _emitCounters();
  clearMoneyConflicts();
}
