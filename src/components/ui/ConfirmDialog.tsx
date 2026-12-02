"use client";

import { useState, useCallback, createContext, useContext, useRef, useEffect, useId } from "react";
import { m, AnimatePresence } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { spring, duration, ease, scale } from "@/lib/motion/tokens";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
  /** If set, user must type this string to confirm (for destructive actions) */
  requireInput?: string;
  requireInputLabel?: string;
}

interface ConfirmContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextType>({ confirm: () => Promise.resolve(false) });

export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<{
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<Element | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    triggerRef.current = document.activeElement;
    return new Promise((resolve) => {
      setPending({ options, resolve });
      setInputValue("");
    });
  }, []);

  useEffect(() => {
    if (pending?.options.requireInput && inputRef.current) {
      inputRef.current.focus();
    }
  }, [pending]);

  const restoreFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (triggerRef.current instanceof HTMLElement) {
        triggerRef.current.focus();
      }
    });
  }, []);

  const handleConfirm = () => {
    if (pending?.options.requireInput) {
      if (inputValue.toUpperCase().trim() !== pending.options.requireInput.toUpperCase().trim()) {
        return; // don't close — input doesn't match
      }
    }
    pending?.resolve(true);
    setPending(null);
    restoreFocus();
  };

  const handleCancel = () => {
    pending?.resolve(false);
    setPending(null);
    restoreFocus();
  };

  const variantColors = {
    danger: {
      icon: "text-err",
      button: "btn-danger",
      border: "border-[var(--danger-border)]",
    },
    warning: {
      icon: "text-warn",
      button: "btn-primary",
      border: "border-[var(--warning-border)]",
    },
    default: {
    icon: "text-data-text",
    button: "btn-primary",
    border: "border-[var(--border)] dark:border-[var(--border)]",
    },
  };

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      <AnimatePresence>
      {pending && (
        <ConfirmDialogInner
          pending={pending}
          inputValue={inputValue}
          setInputValue={setInputValue}
          inputRef={inputRef}
          handleConfirm={handleConfirm}
          handleCancel={handleCancel}
          variantColors={variantColors}
        />
      )}
      </AnimatePresence>
    </ConfirmContext.Provider>
  );
}

function ConfirmDialogInner({
  pending,
  inputValue,
  setInputValue,
  inputRef,
  handleConfirm,
  handleCancel,
  variantColors,
}: {
  pending: { options: ConfirmOptions; resolve: (v: boolean) => void };
  inputValue: string;
  setInputValue: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handleConfirm: () => void;
  handleCancel: () => void;
  variantColors: Record<string, { icon: string; button: string; border: string }>;
}) {
  const trapRef = useFocusTrap<HTMLDivElement>(true);
  const confirmInputId = useId();

  return (
        <m.div
          className="fixed inset-0 z-[300] flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) handleCancel(); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); handleCancel(); } }}
          role="dialog"
          aria-modal="true"
          aria-label={pending.options.title}
          initial={{ backgroundColor: 'rgba(0,0,0,0)' }}
          animate={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          exit={{ backgroundColor: 'rgba(0,0,0,0)' }}
          transition={{ duration: duration.fast, ease: ease.out }}
        >
          <m.div ref={trapRef} className={cn(
            "w-full max-w-sm rounded-xl border p-5 shadow-lg",
            variantColors[pending.options.variant || "default"].border
          )} style={{ background: 'var(--surface)' }}
            initial={{ opacity: 0, scale: scale.modalEnter, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: spring.default }}
            exit={{ opacity: 0, scale: scale.modalEnter, y: 4, transition: { duration: duration.exit, ease: ease.in } }}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                size={20}
                className={cn("mt-0.5 shrink-0", variantColors[pending.options.variant || "default"].icon)}
              />
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {pending.options.title}
                </h3>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {pending.options.message}
                </p>
                {pending.options.requireInput && (
                  <div className="mt-3">
                    <label htmlFor={confirmInputId} className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {pending.options.requireInputLabel || `Type "${pending.options.requireInput}" to confirm`}
                    </label>
                    <input
                      id={confirmInputId}
                      ref={inputRef}
                      type="text"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleConfirm(); }}
                      className="form-input mt-1"
                      placeholder={pending.options.requireInput}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={handleCancel}
                className="btn-ghost btn-md"
                style={{ color: 'var(--text-primary)' }}
              >
                {pending.options.cancelLabel || "Cancel"}
              </button>
              <button
                onClick={handleConfirm}
                disabled={
                  pending.options.requireInput
                    ? inputValue.toUpperCase().trim() !== pending.options.requireInput.toUpperCase().trim()
                    : false
                }
                className={cn(
                  "btn-md disabled:opacity-40",
                  variantColors[pending.options.variant || "default"].button
                )}
              >
                {pending.options.confirmLabel || "Confirm"}
              </button>
            </div>
          </m.div>
        </m.div>
  );
}
