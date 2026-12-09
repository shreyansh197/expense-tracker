"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { db } from "@/lib/db";
import { Art } from "@/components/paper/Art";
import "@/components/paper/paper.css";

/** How long "Back online" stays before it leaves on its own. */
const BACK_MS = 2600;
const LEAVE_MS = 280;

type Phase = "hidden" | "offline" | "folded" | "back" | "leaving";

/** Changes waiting to send, so the slip can say what is safe rather than what is wrong. */
function usePendingCount(active: boolean): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const read = () =>
      db.mutations
        .count()
        .then((n) => alive && setCount(n))
        .catch(() => {});
    read();
    const id = setInterval(read, 2500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [active]);
  return count;
}

const entries = (n: number) => (n === 1 ? "1 change" : `${n} changes`);

/**
 * Offline, said the way a paper app would say it.
 *
 * Not a warning — nothing is wrong with what you are doing. The slip drops
 * in at the top with a paper plane on a loop that never quite leaves, says
 * you can keep logging, and counts what is waiting to send. Fold it away and
 * it becomes a small tab at the top edge; tap the tab to bring it back.
 *
 * When the connection returns it does not just vanish: it turns into
 * "Back online", says how many changes are going out now, and leaves on
 * its own a moment later — so you see the loop close.
 */
export function OfflineScreen() {
  const isOnline = useOnlineStatus();
  const [phase, setPhase] = useState<Phase>("hidden");
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState(0);
  const pending = usePendingCount(phase === "offline" || phase === "folded");
  const lastPending = useRef(0);
  useEffect(() => {
    lastPending.current = pending;
  }, [pending]);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const phaseRef = useRef<Phase>("hidden");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const goBack = useCallback(() => {
    setSent(lastPending.current);
    setPhase("back");
    later(() => setPhase("leaving"), BACK_MS);
    later(() => setPhase("hidden"), BACK_MS + LEAVE_MS);
  }, []);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (!isOnline) {
      // A blip shorter than this is not worth a banner.
      later(() => setPhase((p) => (p === "folded" ? p : "offline")), 600);
      return;
    }
    later(() => {
      setChecking(false);
      const p = phaseRef.current;
      if (p === "offline" || p === "folded") goBack();
    }, 0);
  }, [isOnline, goBack]);

  const check = useCallback(async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await fetch("/favicon.ico?_=" + Date.now(), { cache: "no-store", method: "HEAD" });
      if (res.ok) goBack();
    } catch {
      /* still offline */
    }
    later(() => setChecking(false), 500);
  }, [checking, goBack]);

  if (phase === "hidden") return null;

  // Sits above every sheet: you may be mid-entry when the signal goes.
  const layer = { zIndex: "var(--z-splash)" as unknown as number, top: "calc(10px + env(safe-area-inset-top, 0px))" };

  if (phase === "folded") {
    return (
      <div className="es-tokens">
        <button
          type="button"
          className="es-bar-tab"
          style={layer}
          onClick={() => setPhase("offline")}
          aria-label={`Offline${pending ? `, ${entries(pending)} waiting to send` : ""}. Show details`}
        >
          <span className="es-live-dot" aria-hidden="true" />
          Offline{pending ? ` · ${pending}` : ""}
        </button>
      </div>
    );
  }

  const back = phase === "back" || phase === "leaving";
  return (
    <div className="es-tokens">
      <div
        className="es-bar"
        role={back ? "status" : "alert"}
        aria-live={back ? "polite" : "assertive"}
        data-leaving={phase === "leaving" ? "" : undefined}
        style={layer}
      >
        <span className="es-bar-art">
          <Art name={back ? "sealed" : "plane"} size={34} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="es-bar-title">{back ? "Back online" : "You're offline"}</p>
          <p className="es-bar-sub">
            {back
              ? sent > 0
                ? `Sending ${entries(sent)} now.`
                : "Everything is up to date."
              : pending > 0
                ? `Keep logging. ${entries(pending)} will send when you're back.`
                : "Keep logging. It all saves here and sends later."}
          </p>
        </div>
        {!back && (
          <>
            <button type="button" className="es-bar-btn" onClick={check} disabled={checking} aria-label="Check the connection again">
              {checking ? <span className="es-spin" aria-hidden="true" /> : "Check"}
            </button>
            <button type="button" className="es-bar-x" onClick={() => setPhase("folded")} aria-label="Fold the offline notice away">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 10l4-4 4 4" />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
