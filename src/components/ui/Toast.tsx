"use client";

import { useState, useCallback, createContext, useContext, useRef, useEffect } from "react";
import "@/components/paper/paper.css";

type ToastType = "success" | "error" | "info";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
  leaving?: boolean;
}

interface ToastContextType {
  toast: (message: string, type?: ToastType, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextType>({ toast: () => {} });

export const useToast = () => useContext(ToastContext);

let nextId = 0;
/** Long enough to read a line; longer when there is something to tap. */
const TIME = { plain: 3200, action: 6000 };
const LEAVE_MS = 220;

/**
 * The app's one voice for "that happened": the same dark slip Home uses
 * for a logged spend, from anywhere — an update ready, a session that
 * ended, a change that came in from another phone.
 *
 * One line, a mark that says what kind of news it is (a tick drawn in, a
 * red bar, a quiet dot), and at most one thing to do about it. A thin rule
 * runs down along the bottom while there is an action, so you can see how
 * long you have. Swipe it sideways to dismiss.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), LEAVE_MS);
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
  }, []);

  const addToast = useCallback(
    (message: string, type: ToastType = "success", action?: ToastAction) => {
      const id = nextId++;
      // Three at most; the oldest makes room.
      setToasts((prev) => [...prev.filter((t) => !t.leaving).slice(-2), { id, message, type, action }]);
      timers.current.set(id, setTimeout(() => removeToast(id), action ? TIME.action : TIME.plain));
    },
    [removeToast],
  );

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => clearTimeout(t));
  }, []);

  return (
    <ToastContext.Provider value={{ toast: addToast }}>
      {children}
      <div className="es-tokens">
        <div className="es-toasts">
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onClose={() => removeToast(t.id)} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function Mark({ type }: { type: ToastType }) {
  if (type === "success") {
    return (
      <svg className="es-toast-mark" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="9" stroke="var(--ok)" strokeWidth="2" />
        <path className="es-art-draw" d="M6.8 11.4l2.8 2.8 5.6-6" stroke="var(--ok)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
      </svg>
    );
  }
  if (type === "error") {
    return (
      <svg className="es-toast-mark" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="9" stroke="var(--over)" strokeWidth="2" />
        <path d="M11 6.5v5.5" stroke="var(--over)" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="11" cy="15.4" r="1.3" fill="var(--over)" />
      </svg>
    );
  }
  return (
    <svg className="es-toast-mark" viewBox="0 0 22 22" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="4" fill="var(--on-dock)" className="es-art-dot" style={{ transformOrigin: "11px 11px" }} />
    </svg>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  return (
    <div
      ref={ref}
      className="es-toast"
      data-leaving={toast.leaving ? "" : undefined}
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
      onPointerDown={(e) => {
        start.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (start.current === null || !ref.current) return;
        const dx = e.clientX - start.current;
        ref.current.style.transform = `translateX(${dx}px)`;
        ref.current.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 220));
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!ref.current || s === null) return;
        if (Math.abs(e.clientX - s) > 90) onClose();
        else {
          ref.current.style.transform = "";
          ref.current.style.opacity = "";
        }
      }}
      onPointerCancel={() => {
        start.current = null;
        if (ref.current) {
          ref.current.style.transform = "";
          ref.current.style.opacity = "";
        }
      }}
    >
      <Mark type={toast.type} />
      <span className="es-toast-text">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="es-toast-act"
          onClick={() => {
            toast.action!.onClick();
            onClose();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="es-bar-x" onClick={onClose} aria-label="Dismiss" style={{ width: 40, height: 40 }}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
        </svg>
      </button>
      {toast.action && <span className="es-toast-timer" aria-hidden="true" style={{ animationDuration: `${TIME.action}ms` }} />}
    </div>
  );
}
