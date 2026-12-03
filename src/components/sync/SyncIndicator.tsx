"use client";

import { WifiOff, RefreshCw, AlertCircle } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { trySyncPush } from "@/lib/syncEngine";

export function SyncIndicator() {
  const isOnline = useOnlineStatus();
  const { syncStatus, pendingCount } = useSyncStatus();

  const effective = isOnline ? syncStatus : "offline";

  return (
    <div className="flex items-center px-2.5" role="status">
      {/* Healthy sync is the default, so it is the quietest state: one small dot. */}
      {effective === "synced" && (
        <span className="flex h-6 w-4 items-center justify-center" title="Synced">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--success)' }} aria-hidden="true" />
          <span className="sr-only">Synced</span>
        </span>
      )}
      {effective === "syncing" && (
        <span className="flex h-6 w-4 items-center justify-center" style={{ color: 'var(--text-tertiary)' }} title="Syncing...">
          <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
          <span className="sr-only">Syncing</span>
        </span>
      )}
      {effective === "offline" && (
        <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }} title="Offline">
          <WifiOff size={15} aria-hidden="true" />
          <span className="sr-only">Offline</span>
          {pendingCount > 0 && (
            <span className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none font-numeric" style={{ background: 'var(--warning-soft)', color: 'var(--warning-text)' }}>
              {pendingCount}
            </span>
          )}
        </span>
      )}
      {effective === "error" && (
        <button
          onClick={() => trySyncPush(undefined, true)}
          className="flex min-h-11 items-center gap-1 rounded-ui-full px-2 transition-colors hover:bg-[var(--surface-secondary)]"
          style={{ color: 'var(--danger-text)' }}
          title="Sync failed — tap to retry"
          aria-label="Retry sync"
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span className="text-xs font-medium">Retry</span>
        </button>
      )}
    </div>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium" style={{ background: 'var(--warning-soft)', color: 'var(--warning-text)' }}>
      <WifiOff size={12} />
      You&apos;re offline — you can still log expenses. Changes sync when you reconnect.
    </div>
  );
}
