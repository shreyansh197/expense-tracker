"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { typedAmount } from "@/lib/money";
import { createPortal } from "react-dom";
import { useConfirm } from "@/components/ui/ConfirmDialog";

/**
 * The pieces every settings screen is built from.
 *
 * The rule they enforce: a settings page is a list of things you can change,
 * each saying its current value — not a page of sentences about them.
 * Explanation is one short line under a control, and only where the control
 * cannot speak for itself. Anything you edit opens in a Sheet over the page,
 * so you never lose your place.
 */

// ── lists ────────────────────────────────────────────────────────

/** A titled card of rows. */
export function Group({ label, aside, delay, children }: { label?: string; aside?: ReactNode; delay?: string; children: ReactNode }) {
  return (
    <section className={delay ? "es-fade" : undefined} style={delay ? { animationDelay: delay } : undefined}>
      {(label || aside) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          {label && <p className="es-grp">{label}</p>}
          {aside && (
            <p className="es-grp" style={{ color: "var(--ink-4)" }}>
              {aside}
            </p>
          )}
        </div>
      )}
      <div className="es-set">{children}</div>
    </section>
  );
}

function RowBody({ label, sub, value, figure, tone }: { label: ReactNode; sub?: ReactNode; value?: ReactNode; figure?: boolean; tone?: "danger" }) {
  return (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14.5, color: tone === "danger" ? "var(--over)" : "var(--ink)" }}>{label}</span>
        {sub && <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 2 }}>{sub}</span>}
      </span>
      {value != null && value !== "" && (
        <span
          className={figure ? "es-mono" : undefined}
          style={{ fontSize: figure ? 14 : 13.5, color: figure ? "var(--ink)" : "var(--ink-3)", flex: "none", textAlign: "right" }}
        >
          {value}
        </span>
      )}
    </>
  );
}

/** A row that goes to another page. */
export function Row({ href, label, sub, value, figure }: { href: string; label: string; sub?: string; value?: ReactNode; figure?: boolean }) {
  return (
    <Link href={href} className="es-srow">
      <RowBody label={label} sub={sub} value={value} figure={figure} />
      <span className="es-arr" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

/** A row that does something here: opens a sheet, picks a file, expands. */
export function ActionRow({
  label,
  sub,
  value,
  figure,
  onClick,
  tone,
  expanded,
  arrow = true,
}: {
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  figure?: boolean;
  onClick: () => void;
  tone?: "danger";
  expanded?: boolean;
  arrow?: boolean;
}) {
  return (
    <button type="button" className="es-srow" onClick={onClick} aria-expanded={expanded}>
      <RowBody label={label} sub={sub} value={value} figure={figure} tone={tone} />
      {arrow && (
        <span className={`es-arr${expanded !== undefined ? " es-arr-turn" : ""}`} aria-hidden="true">
          →
        </span>
      )}
    </button>
  );
}

/** A row holding a control of its own, typically a Switch. */
export function ControlRow({ label, sub, children }: { label: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="es-srow">
      <RowBody label={label} sub={sub} />
      {children}
    </div>
  );
}

export function Switch({ on, label, onToggle, disabled }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      disabled={disabled}
      style={{
        width: 40,
        height: 23,
        borderRadius: 12,
        flex: "none",
        border: "none",
        padding: 0,
        position: "relative",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : 1,
        background: on ? "var(--ink)" : "var(--rule)",
        transition: "background .22s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: on ? 20 : 3,
          width: 17,
          height: 17,
          borderRadius: 9,
          background: "var(--card)",
          transition: "left .22s cubic-bezier(.3,1.3,.5,1)",
        }}
      />
    </button>
  );
}

/** A tappable row that is one of several choices. Solid when chosen, a ring until then. */
export function Choice({ on, onPick, children, value }: { on: boolean; onPick: () => void; children: ReactNode; value?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="es-srow">
      <span
        aria-hidden="true"
        style={{ width: 16, height: 16, borderRadius: 8, flex: "none", boxSizing: "border-box", boxShadow: "inset 0 0 0 1.5px var(--ink-3)", display: "grid", placeItems: "center" }}
      >
        {on && <span className="es-dot-on" style={{ width: 16, height: 16, borderRadius: 8, background: "var(--ink)" }} />}
      </span>
      <span style={{ flex: 1, fontSize: 14.5 }}>{children}</span>
      {value != null && <span style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{value}</span>}
    </button>
  );
}

/** A row of mutually exclusive options, like the theme picker on the You page. */
export function Segmented<T extends string | number>({
  options,
  value,
  onPick,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <span role="radiogroup" aria-label={label} style={{ display: "inline-flex", gap: 3, padding: 3, borderRadius: 11, background: "var(--rule-2)", flex: "none" }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className="es-mono"
            style={{
              height: 36,
              padding: "0 12px",
              borderRadius: 8,
              border: "none",
              fontSize: 11,
              letterSpacing: ".6px",
              cursor: "pointer",
              background: on ? "var(--ink)" : "transparent",
              color: on ? "var(--paper)" : "var(--ink-3)",
              transition: "background .2s, color .2s",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </span>
  );
}

// ── slips ────────────────────────────────────────────────────────

/** A slip torn off the roll: perforated top, card below. */
export function Slip({ label, aside, children, id, pad = "14px 16px" }: { label?: string; aside?: ReactNode; children: ReactNode; id?: string; pad?: string }) {
  return (
    <section id={id} style={{ scrollMarginTop: 16 }}>
      <div className="es-perf" />
      <div style={{ background: "var(--card)", padding: pad, borderRadius: "0 0 6px 6px" }}>
        {(label || aside) && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
            {label && (
              <p className="es-grp" style={{ margin: 0 }}>
                {label}
              </p>
            )}
            {aside && (
              <p className="es-grp" style={{ margin: 0, color: "var(--ink-4)" }}>
                {aside}
              </p>
            )}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

/** The one figure a page is about, set large, with a caption under it. */
export function Stat({ label, value, caption, aside }: { label: string; value: ReactNode; caption?: ReactNode; aside?: ReactNode }) {
  return (
    <Slip label={label} aside={aside}>
      <div className="es-display" style={{ fontSize: 54, lineHeight: 1.02, letterSpacing: "-1.4px", margin: "4px 0 0" }}>
        {value}
      </div>
      {caption && <p style={{ fontSize: 13.5, color: "var(--ink-3)", margin: "8px 0 0" }}>{caption}</p>}
    </Slip>
  );
}

export function Pill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      className="es-mono"
      style={{
        fontSize: 11,
        letterSpacing: "1px",
        padding: "3px 8px",
        borderRadius: 6,
        flex: "none",
        background: on ? "var(--ink)" : "transparent",
        color: on ? "var(--paper)" : "var(--ink-3)",
        boxShadow: on ? "none" : "inset 0 0 0 1px var(--rule)",
      }}
    >
      {children}
    </span>
  );
}

/** One short grey line under a control. If it needs two sentences, the control is wrong. */
export function Note({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <p style={{ fontSize: 12, lineHeight: 1.45, color: "var(--ink-3)", margin: "6px 0 0", ...style }}>{children}</p>;
}

/** What just happened. A tick that draws itself for good news, red for bad. */
/** "note" is calm information: no tick, no alert, no red. */
export function Said({ tone, children }: { tone: "ok" | "err" | "note"; children: ReactNode }) {
  return (
    <p
      key={String(children)}
      role={tone === "err" ? "alert" : "status"}
      className={tone === "err" ? "es-shake" : undefined}
      style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, margin: "10px 0 0", color: tone === "err" ? "var(--over)" : "var(--ink-2)" }}
    >
      {tone === "ok" && (
        <svg className="es-tick" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
          <path d="M3 8.5l3.2 3.2L13 4.8" />
        </svg>
      )}
      <span>{children}</span>
    </p>
  );
}

// ── controls ─────────────────────────────────────────────────────

type BtnKind = "ink" | "quiet" | "danger";

/** Ink is the one thing the screen is for, quiet is everything else, danger is the app's only red. */
export function Btn({
  kind = "quiet",
  children,
  onClick,
  disabled,
  type = "button",
  style,
  small,
  label,
}: {
  kind?: BtnKind;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  style?: CSSProperties;
  small?: boolean;
  /** Accessible name, when the visible text alone is ambiguous. */
  label?: string;
}) {
  const look: Record<BtnKind, CSSProperties> = {
    ink: { background: "var(--ink)", color: "var(--paper)", border: "1px solid var(--ink)" },
    quiet: { background: "transparent", color: "var(--ink)", border: "1px solid var(--edge)" },
    danger: { background: "var(--over)", color: "var(--card)", border: "1px solid var(--over)" },
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="es-press"
      style={{
        height: small ? 34 : 46,
        padding: small ? "0 12px" : "0 18px",
        borderRadius: small ? 10 : 13,
        fontSize: small ? 13 : 14.5,
        fontWeight: 600,
        fontFamily: "inherit",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.4 : 1,
        transition: "opacity .2s",
        ...look[kind],
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** A labelled text field on a hairline. */
export function Field({
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  placeholder,
  maxLength,
  mono,
  autoFocus,
  onEnter,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: "text" | "numeric" | "decimal" | "email";
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  mono?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  const id = useId();
  return (
    <label style={{ display: "block", marginTop: 14 }} htmlFor={id}>
      <span className="es-grp" style={{ display: "block", margin: 0 }}>
        {label}
      </span>
      <input
        id={id}
        type={type}
        value={value}
        inputMode={inputMode}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={maxLength}
        autoFocus={autoFocus}
        enterKeyHint={onEnter ? "done" : "next"}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) onEnter();
        }}
        // es-bare drops the native box; es-field-line draws the underline and
        // darkens it on focus — the visible replacement for the outline.
        className={`es-bare es-field-line${mono ? " es-mono" : ""}`}
        style={{
          display: "block",
          width: "100%",
          boxSizing: "border-box",
          padding: "9px 0 8px",
          fontSize: 16, // under 16px and iOS zooms the page on focus
          fontFamily: mono ? undefined : "inherit",
        }}
      />
    </label>
  );
}

/** An amount, set large on a 2px ink rule — the figure is the point of the form. */
export function AmountField({
  label,
  symbol,
  value,
  onChange,
  autoFocus,
  onEnter,
  placeholder = "0",
}: {
  label: string;
  symbol: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  onEnter?: () => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <label style={{ display: "block", marginTop: 14 }} htmlFor={id}>
      <span className="es-grp" style={{ display: "block", margin: 0 }}>
        {label}
      </span>
      {/* The rule thickens while the field has focus (es-amount-line) — without
          it, tabbing in changed nothing but the caret. */}
      <span className="es-amount-line" style={{ display: "flex", alignItems: "baseline", gap: 4, borderBottom: "2px solid var(--ink)", paddingBottom: 6, marginTop: 4 }}>
        <span className="es-display" style={{ fontSize: 30 }}>
          {symbol}
        </span>
        <input
          id={id}
          inputMode="decimal"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(typedAmount(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) onEnter();
          }}
          placeholder={placeholder}
          className="es-display es-bare es-fs-30"
          style={{ flex: 1, minWidth: 0, fontSize: 30 }}
        />
      </span>
    </label>
  );
}

// ── surfaces ─────────────────────────────────────────────────────

/** Content that opens in place under the row that asked for it. */
export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className="es-exp" data-open={open ? "yes" : "no"} aria-hidden={!open}>
      <div>{children}</div>
    </div>
  );
}

/** How far down a sheet has to be dragged before letting go closes it. */
const SHEET_SWIPE_CLOSE = 80;

/**
 * A slip torn off the bottom of the roll, over the page.
 *
 * Every edit opens in one. Replacing the page with a form loses your place
 * and the context of what you were editing; a sheet keeps both in sight,
 * dimmed, underneath — and closes the way it came.
 */
export function Sheet({
  open,
  onClose,
  title,
  kicker,
  children,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A small mono line above the title ("YOUR CATEGORIES"). */
  kicker?: string;
  children: ReactNode;
  /** False for a choice that must be made: no close button, no Escape, no tap-away. */
  dismissible?: boolean;
}) {
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { confirm } = useConfirm();
  /** Something was typed into the sheet since it opened. */
  const dirty = useRef(false);
  const asking = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    // Tap-away, Escape and swipe all come through here. If something was
    // typed, they ask first; the sheet's own buttons close it directly.
    close.current = !dismissible
      ? () => {}
      : async () => {
          if (asking.current) return;
          if (dirty.current) {
            asking.current = true;
            const ok = await confirm({
              title: "Discard what you typed?",
              message: "It hasn't been saved.",
              confirmLabel: "Discard",
              cancelLabel: "Keep Editing",
              variant: "danger",
            });
            asking.current = false;
            if (!ok) return;
          }
          onClose();
        };
  });
  useEffect(() => {
    if (open) dirty.current = false;
  }, [open]);

  // The Android back button (and a browser's back) closes the sheet instead
  // of leaving the page: an open sheet takes one history step of its own.
  useEffect(() => {
    if (!open || !dismissible || typeof window === "undefined") return;
    window.history.pushState({ ...(window.history.state ?? {}), esSheet: true }, "");
    let popped = false;
    const onPop = () => {
      popped = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.esSheet) window.history.back();
    };
  }, [open, dismissible]);

  // Swipe down on the top of the sheet to close it.
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const onGrabDown = (e: React.PointerEvent) => {
    if (!dismissible) return;
    drag.current = { y: e.clientY, dy: 0 };
  };
  const onGrabMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.current.style.transition = "none";
    panel.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onGrabUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    panel.current.style.transition = "transform .22s cubic-bezier(.22,1,.36,1)";
    panel.current.style.transform = "";
    if (d.dy > SHEET_SWIPE_CLOSE) close.current();
  };

  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setMounted(false);
      setLeaving(false);
    }, 240);
    return () => clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const back = document.activeElement as HTMLElement | null;
    // Focus the sheet itself unless something in it asked for focus.
    requestAnimationFrame(() => {
      if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus();
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
      back?.focus?.();
    };
  }, [mounted]);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(
    <div
      className="es-home"
      style={{ position: "fixed", inset: 0, minHeight: 0, background: "transparent", overflow: "visible", zIndex: 80, pointerEvents: "none" }}
    >
      <div className="es-scrim" data-leaving={leaving ? "" : undefined} onClick={() => close.current()} style={{ pointerEvents: "auto" }} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="es-sheet-panel"
        data-leaving={leaving ? "" : undefined}
        style={{ pointerEvents: "auto" }}
        onInput={(e) => {
          // Typing counts; flipping a switch or picking from a list does not.
          const t = e.target as HTMLInputElement;
          const typed = t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !/^(checkbox|radio|range|color|file)$/.test(t.type));
          if (typed && t.value !== "") dirty.current = true;
        }}
      >
        <div
          className="es-sheet-grab"
          onPointerDown={onGrabDown}
          onPointerMove={onGrabMove}
          onPointerUp={onGrabUp}
          onPointerCancel={onGrabUp}
        >
        <div aria-hidden="true" style={{ width: 36, height: 4, borderRadius: 2, background: "var(--edge)", margin: "2px auto 10px" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            {kicker && (
              <p className="es-mono" style={{ margin: "0 0 4px", fontSize: 11, letterSpacing: "1.5px", color: "var(--ink-3)" }}>
                {kicker}
              </p>
            )}
            <h2 className="es-display" style={{ fontSize: 21, margin: 0, letterSpacing: "-0.3px" }}>
              {title}
            </h2>
          </div>
          {dismissible && (
          <button
            type="button"
            aria-label="Close"
            onClick={() => close.current()}
            className="es-press es-sheet-close"
            style={{ width: 34, height: 34, borderRadius: 10, border: "1px solid var(--rule)", background: "transparent", color: "var(--ink-2)", display: "grid", placeItems: "center", cursor: "pointer", flex: "none" }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
          )}
        </div>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Two buttons at the foot of a sheet: the action, and the way out. */
export function SheetActions({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", gap: 8, marginTop: 20 }}>{children}</div>;
}
