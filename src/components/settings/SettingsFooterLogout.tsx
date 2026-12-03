"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/ui/Toast";

export function SettingsFooterLogout() {
  const { logout } = useAuth();
  const { toast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      toast("Logged out");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div
        className="pt-2"
        style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-center text-xs sm:text-left" style={{ color: 'var(--text-muted)' }}>
          Logs out the current session only.{" "}
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("settings:open-section", { detail: "security" }));
              requestAnimationFrame(() => {
                document.getElementById("header-security")?.scrollIntoView({ behavior: "smooth", block: "start" });
              });
            }}
            className="underline underline-offset-2 transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            Log out of all devices
          </button>
        </p>
        <button
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-card)] border px-6 text-sm font-medium transition-colors hover:bg-[var(--danger-soft)] disabled:opacity-50 sm:w-auto"
          style={{ background: 'var(--surface)', borderColor: 'var(--border-card)', color: 'var(--danger-text)' }}
        >
          <LogOut size={17} aria-hidden="true" />
          {loggingOut ? "Logging out..." : "Log out"}
        </button>
      </div>
    </div>
  );
}
