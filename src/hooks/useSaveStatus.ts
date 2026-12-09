"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { getSyncCounters, isStuck, onDeadLetterChange, onSyncCountersChange } from "@/lib/syncEngine";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

export interface SaveStatus {
  /** Changes on this phone not yet in the account. */
  pending: number;
  /** Of those, the ones that need a person (see isStuck). */
  stuck: number;
  /** Last time this session talked to the account, 0 = not yet. */
  lastSyncedAt: number;
  online: boolean;
}

/**
 * Where your changes are, for a single quiet line on the You page — so
 * anyone who wants to check can, and nobody is interrupted to be told.
 */
export function useSaveStatus(): SaveStatus {
  const online = useOnlineStatus();
  const [state, setState] = useState({ pending: 0, stuck: 0, lastSyncedAt: 0 });

  useEffect(() => {
    let alive = true;
    const read = async () => {
      const wid = getActiveWorkspaceId();
      const rows = wid ? await db.mutations.where("workspaceId").equals(wid).toArray().catch(() => []) : [];
      const c = getSyncCounters();
      const now = Date.now();
      if (!alive) return;
      setState({
        pending: rows.length,
        stuck: rows.filter((m) => isStuck(m, now)).length,
        lastSyncedAt: Math.max(c.lastPushAt, c.lastPullAt),
      });
    };
    void read();
    const id = setInterval(read, 4000);
    const offCounters = onSyncCountersChange(() => void read());
    const offDead = onDeadLetterChange(() => void read());
    return () => {
      alive = false;
      clearInterval(id);
      offCounters();
      offDead();
    };
  }, []);

  return { ...state, online };
}

/** "just now", "4 min ago", "2 h ago", or a date. */
export function agoText(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The one line itself, worded for each state. */
export function saveLine({ pending, stuck, lastSyncedAt, online }: SaveStatus, now = Date.now()): { text: string; tone: "ok" | "wait" | "look" } {
  if (stuck > 0) return { text: stuck === 1 ? "1 change needs a look — see the note at the top" : `${stuck} changes need a look — see the note at the top`, tone: "look" };
  if (pending > 0) {
    const n = pending === 1 ? "1 change" : `${pending} changes`;
    return { text: online ? `${n} sending` : `${n} waiting to send`, tone: "wait" };
  }
  return { text: lastSyncedAt ? `All saved · synced ${agoText(lastSyncedAt, now)}` : "All saved", tone: "ok" };
}
