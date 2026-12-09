"use client";

import { useState, useCallback, createContext, useContext, useRef, useEffect, useId } from "react";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import "@/components/paper/paper.css";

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

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {pending && (
        <ConfirmDialogInner
          pending={pending}
          inputValue={inputValue}
          setInputValue={setInputValue}
          inputRef={inputRef}
          handleConfirm={handleConfirm}
          handleCancel={handleCancel}
        />
      )}
    </ConfirmContext.Provider>
  );
}

/**
 * A question that must be answered before something happens. Paper card,
 * the question as a headline, one line on what it does, and the two
 * answers — the safe one first, the one that does it in ink (or red, when
 * it cannot be undone). Type-to-confirm for the few things that deserve it.
 */
function ConfirmDialogInner({
  pending,
  inputValue,
  setInputValue,
  inputRef,
  handleConfirm,
  handleCancel,
}: {
  pending: { options: ConfirmOptions; resolve: (v: boolean) => void };
  inputValue: string;
  setInputValue: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handleConfirm: () => void;
  handleCancel: () => void;
}) {
  const trapRef = useFocusTrap<HTMLDivElement>(true);
  const confirmInputId = useId();
  const danger = pending.options.variant === "danger";
  const blocked = pending.options.requireInput
    ? inputValue.toUpperCase().trim() !== pending.options.requireInput.toUpperCase().trim()
    : false;
  return (
    <div className="es-tokens">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={pending.options.title}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); handleCancel(); } }}
        style={{ position: "fixed", inset: 0, zIndex: 300, display: "grid", placeItems: "center", padding: 20 }}
      >
        <div className="es-scrim" aria-hidden="true" onClick={handleCancel} />
        <div
          ref={trapRef}
          className="es-page-in"
          style={{
            position: "relative",
            zIndex: 81,
            width: "100%",
            maxWidth: 360,
            boxSizing: "border-box",
            padding: "22px 20px 18px",
            borderRadius: 22,
            background: "var(--card)",
            color: "var(--ink)",
            fontFamily: "var(--font-geist), ui-sans-serif, system-ui, sans-serif",
          }}
        >
          <h3 className="es-display" style={{ margin: 0, fontSize: 21, letterSpacing: "-0.4px", fontWeight: 600 }}>
            {pending.options.title}
          </h3>
          <p style={{ margin: "8px 0 0", fontSize: 14.5, lineHeight: 1.5, color: "var(--ink-3)" }}>{pending.options.message}</p>
          {pending.options.requireInput && (
            <div style={{ marginTop: 14 }}>
              <label htmlFor={confirmInputId} className="es-grp" style={{ display: "block", margin: 0 }}>
                {pending.options.requireInputLabel || `Type "${pending.options.requireInput}" to confirm`}
              </label>
              <input
                id={confirmInputId}
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleConfirm(); }}
                className="es-bare es-field-line es-mono"
                placeholder={pending.options.requireInput}
                style={{ display: "block", width: "100%", boxSizing: "border-box", padding: "9px 0 8px", fontSize: 16 }}
              />
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
            <button
              type="button"
              onClick={handleCancel}
              className="es-press"
              style={{ flex: 1, minHeight: 48, borderRadius: 14, border: "1px solid var(--edge)", background: "transparent", color: "var(--ink)", font: "inherit", fontSize: 15, fontWeight: 600, cursor: "pointer" }}
            >
              {pending.options.cancelLabel || "Cancel"}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={blocked}
              className="es-press"
              style={{
                flex: 1,
                minHeight: 48,
                borderRadius: 14,
                border: "none",
                background: danger ? "var(--over)" : "var(--ink)",
                color: danger ? "var(--card)" : "var(--paper)",
                font: "inherit",
                fontSize: 15,
                fontWeight: 650,
                cursor: blocked ? "default" : "pointer",
                opacity: blocked ? 0.4 : 1,
                transition: "opacity .2s",
              }}
            >
              {pending.options.confirmLabel || "Confirm"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
