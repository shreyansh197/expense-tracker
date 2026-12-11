"use client";

import { useSyncExternalStore } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getSyncPhase, onSyncPhaseChange } from "@/lib/syncEngine";
import type { SyncStatus } from "@/types";

function subscribeSyncPhase(cb: () => void) {
  return onSyncPhaseChange(cb);
}

function getSnapshot() {
  return getSyncPhase();
}

export function useSyncStatus(): { syncStatus: SyncStatus } {
  const isOnline = useOnlineStatus();
  const phase = useSyncExternalStore(subscribeSyncPhase, getSnapshot, () => "idle" as const);

  let syncStatus: SyncStatus;
  if (!isOnline) {
    syncStatus = "offline";
  } else if (phase === "error") {
    syncStatus = "error";
  } else if (phase === "syncing") {
    syncStatus = "syncing";
  } else {
    // phase is idle — don't show spinning icon just because mutations are queued;
    // the next poll cycle will push them. Avoids permanent spinner from stuck mutations.
    syncStatus = "synced";
  }

  return { syncStatus };
}
