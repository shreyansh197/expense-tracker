"use client";

import { useState, useCallback, createContext, useContext } from "react";
import { m, AnimatePresence, useReducedMotion } from "framer-motion";
import { CheckCircle, XCircle, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { duration as motionDuration, ease } from "@/lib/motion/tokens";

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
}

interface ToastContextType {
  toast: (message: string, type?: ToastType, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextType>({ toast: () => {} });

export const useToast = () => useContext(ToastContext);

let nextId = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = useCallback((message: string, type: ToastType = "success", action?: ToastAction) => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 6000 : 3000);
  }, []);

  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast: addToast }}>
      {children}
      <div className="fixed bottom-32 left-1/2 z-[400] flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4 lg:bottom-6 lg:left-auto lg:right-6 lg:translate-x-0 lg:px-0" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onClose={() => removeToast(t.id)} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const duration = toast.action ? 6000 : 3000;
  const shouldReduceMotion = useReducedMotion();

  const Icon =
    toast.type === "success" ? CheckCircle :
    toast.type === "error" ? XCircle : AlertCircle;

  // One opaque surface for every toast (soft status tints are translucent in dark
  // and would let the page show through). Status is carried by the icon + timer.
  const iconColor =
    toast.type === "success" ? "text-ok-text"
    : toast.type === "error" ? "text-err-text"
    : "text-[var(--text-secondary)]";

  const progressColor =
    toast.type === "success" ? "bg-ok"
    : toast.type === "error" ? "bg-err"
    : "bg-info";

  return (
    <m.div
      layout={!shouldReduceMotion}
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: shouldReduceMotion ? 0 : motionDuration.exit } }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: motionDuration.normal, ease: ease.out }}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0, right: 0.5 }}
      onDragEnd={(_e, info) => { if (info.offset.x > 100) onClose(); }}
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
      className={cn(
        "relative flex items-center gap-3 overflow-hidden rounded-2xl border px-4 py-3.5",
      )}
      style={{
        background: "var(--surface-popover)",
        borderColor: "var(--border)",
        color: "var(--text-primary)",
        boxShadow: "var(--shadow-lg)",
      }}
    >
      <Icon size={18} className={cn("shrink-0", iconColor)} aria-hidden="true" />
      <span className="flex-1 text-sm font-medium">{toast.message}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.onClick();
            onClose();
          }}
          className="-my-2 flex min-h-11 shrink-0 items-center px-1 text-[0.8125rem] font-semibold text-accent"
        >
          {toast.action.label}
        </button>
      )}
      <button onClick={onClose} className="shrink-0 opacity-60 hover:opacity-100" aria-label="Dismiss">
        <X size={14} />
      </button>
      {toast.action && (
        <div className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden opacity-40">
          <div
            className={cn("toast-timer", progressColor)}
            style={{ "--toast-ms": `${duration}ms` } as React.CSSProperties}
          />
        </div>
      )}
    </m.div>
  );
}
