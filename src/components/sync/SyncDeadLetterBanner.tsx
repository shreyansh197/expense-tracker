"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getDeadLetterMutations,
  retryDeadLetter,
  discardDeadLetter,
  restoreDiscardedMutation,
  onDeadLetterChange,
  REJECT_LIMIT,
} from "@/lib/syncEngine";
import type { IDBMutation } from "@/lib/db";
import { useToast } from "@/components/ui/Toast";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Art } from "@/components/paper/Art";
import "@/components/paper/paper.css";

const NOUN: Record<string, string> = {
  expenses: "a spend",
  business_ledgers: "a ledger",
  business_payments: "a payment",
  workspace_settings: "a setting",
};

/** What you did, in your words — not the queue's. */
function describe(m: IDBMutation): string {
  const what = NOUN[m.table] ?? "a change";
  if (m.table === "workspace_settings") return "Changed a setting";
  return m.operation === "delete" ? `Deleted ${what}` : `Saved ${what}`;
}

/** Why it stuck, as far as the phone can tell. The raw code stays alongside, for support. */
function reason(m: IDBMutation): string {
  if ((m.rejections ?? 0) < REJECT_LIMIT) {
    // Shown because it has waited over a day, not because it was refused.
    const since = new Date(m.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return `Still trying to send it, since ${since}`;
  }
  const e = m.lastError ?? "";
  if (e.startsWith("Rejected")) return "Your account didn't accept it";
  const http = /HTTP (\d{3})/.exec(e);
  if (http) {
    const code = Number(http[1]);
    if (code === 400 || code === 422) return "The server turned it down";
    if (code === 401 || code === 403) return "The server didn't recognise this sign-in";
    if (code === 409) return "It clashed with a change from another phone";
    if (code === 413) return "It was too large to send";
    if (code === 429) return "Too many tries at once";
    if (code >= 500) return "The server had a problem";
  }
  if (/SyncResultError/.test(e)) return "The server didn't accept it";
  if (/Abort|Timeout/i.test(e)) return "The server took too long to answer";
  if (/TypeError|network|Failed to fetch/i.test(e)) return "Couldn't reach the server";
  return "It didn't go through";
}

/**
 * Changes that may never reach your account unless you step in.
 *
 * Rare by design. Network trouble, timeouts, server errors and an expired
 * sign-in are retried quietly, forever — those fix themselves. This shows
 * only when the server has refused a change REJECT_LIMIT times, or one has
 * waited over a day while online (see isStuck in syncEngine).
 *
 * It says the calm thing first — the change is safe on this phone — and
 * leads with Try again. Letting a change go lives inside the list, per
 * change, with Undo: it is never the button beside Try again.
 *
 * It stays out of the way while you are offline: the offline bar already
 * says changes are waiting.
 */
export function SyncDeadLetterBanner() {
  const { toast } = useToast();
  const online = useOnlineStatus();
  const [deadLetter, setDeadLetter] = useState<IDBMutation[]>([]);
  const [expanded, setExpanded] = useState(false);
  // Folded to a tab so it never sits on a header you need; a new failure
  // unfolds it again.
  const [foldedAt, setFoldedAt] = useState<number | null>(null);

  const refresh = useCallback(() => {
    getDeadLetterMutations()
      .then(setDeadLetter)
      .catch(() => setDeadLetter([]));
  }, []);

  useEffect(() => {
    refresh();
    // Poll as a safety net and subscribe to explicit change events so
    // retry/discard (from this banner or elsewhere) update instantly.
    const id = setInterval(refresh, 15_000);
    const unsub = onDeadLetterChange(refresh);
    return () => {
      clearInterval(id);
      unsub();
    };
  }, [refresh]);

  const handleRetry = (localId: number) => {
    retryDeadLetter(localId)
      .then((ok) => {
        toast(ok ? "Sending it again" : "That change already went", ok ? "success" : "info");
        refresh();
      })
      .catch(() => toast("Couldn't try that again", "error"));
  };

  const retryAll = () => {
    Promise.all(deadLetter.map((m) => (m.localId ? retryDeadLetter(m.localId) : Promise.resolve(false))))
      .then(() => {
        toast(deadLetter.length === 1 ? "Sending it again" : `Sending ${deadLetter.length} changes again`, "success");
        setExpanded(false);
        refresh();
      })
      .catch(() => toast("Couldn't try those again", "error"));
  };

  const handleDiscard = (localId: number) => {
    discardDeadLetter(localId)
      .then((discarded) => {
        if (!discarded) {
          toast("That change already went", "info");
          refresh();
          return;
        }
        toast("Let go of that change", "success", {
          label: "Undo",
          onClick: () => {
            restoreDiscardedMutation(discarded)
              .then(() => {
                toast("Change put back", "success");
                refresh();
              })
              .catch(() => toast("Couldn't put it back", "error"));
          },
        });
        refresh();
      })
      .catch(() => toast("Couldn't let that go", "error"));
  };

  if (deadLetter.length === 0) return null;
  if (!online) return null;

  const n = deadLetter.length;
  if (foldedAt !== null && n <= foldedAt) {
    return (
      <div className="es-tokens">
        <button
          type="button"
          className="es-bar-tab"
          onClick={() => setFoldedAt(null)}
          aria-label={`${n} ${n === 1 ? "change" : "changes"} couldn't be saved to your account. Show`}
        >
          <span className="es-live-dot" aria-hidden="true" />
          {n} not saved
        </button>
      </div>
    );
  }
  return (
    <div className="es-tokens">
      <div
        role="region"
        aria-label={`${n} ${n === 1 ? "change" : "changes"} couldn't be saved to your account`}
        aria-live="polite"
        className="es-bar"
        style={{ flexDirection: "column", alignItems: "stretch", gap: 0, padding: 0, overflow: "hidden" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 10px 10px 12px" }}>
          <span className="es-bar-art">
            <Art name="unsent" size={34} />
          </span>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-controls="sync-dead-letter-list"
            className="es-btn"
            data-testid="sync-dead-letter-toggle"
            style={{ flex: 1, minWidth: 0, minHeight: 44, textAlign: "left", color: "inherit", padding: 0 }}
          >
            <span className="es-bar-title" style={{ display: "block" }}>
              {n === 1 ? "1 change couldn't be saved to your account" : `${n} changes couldn't be saved to your account`}
            </span>
            <span className="es-bar-sub" style={{ display: "block" }}>
              {expanded ? "They're still safe on this phone." : "It's still safe on this phone. Tap to see."}
            </span>
          </button>
          {!expanded && (
            <button type="button" className="es-bar-btn" onClick={retryAll}>
              Try again
            </button>
          )}
          <button
            type="button"
            className="es-bar-x"
            onClick={() => {
              setExpanded(false);
              setFoldedAt(n);
            }}
            aria-label="Fold this away"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 10l4-4 4 4" />
            </svg>
          </button>
        </div>

        {expanded && (
          <div id="sync-dead-letter-list" style={{ padding: "0 12px 12px", animation: "es-fade-up .3s ease-out" }}>
            <ul role="list" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: "40dvh", overflowY: "auto" }}>
              {deadLetter.map((m) => (
                <li
                  key={m.localId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 0",
                    borderTop: "1px solid color-mix(in srgb, var(--on-dock) 14%, transparent)",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{describe(m)}</p>
                    <p className="es-bar-sub" style={{ margin: "2px 0 0" }}>
                      {reason(m)}
                    </p>
                    <p className="es-mono" style={{ margin: "3px 0 0", fontSize: 10.5, color: "var(--dock-dim)", letterSpacing: "0.4px" }}>
                      {m.table}:{m.operation} · {m.lastError ?? "unknown"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => m.localId && handleRetry(m.localId)}
                    aria-label={`Retry ${m.table} ${m.operation}`}
                    className="es-bar-btn"
                    style={{ minHeight: 44, padding: "0 12px" }}
                    data-testid={`sync-dead-letter-retry-${m.localId}`}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => m.localId && handleDiscard(m.localId)}
                    aria-label={`Discard ${m.table} ${m.operation}`}
                    className="es-bar-btn"
                    style={{ minHeight: 44, padding: "0 12px", background: "transparent", color: "var(--over)", boxShadow: "inset 0 0 0 1px currentColor" }}
                    data-testid={`sync-dead-letter-discard-${m.localId}`}
                  >
                    Let go
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="es-bar-btn"
              onClick={retryAll}
              style={{ width: "100%", justifyContent: "center", minHeight: 44, marginTop: 6 }}
            >
              {n === 1 ? "Try it again" : `Try all ${n} again`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
