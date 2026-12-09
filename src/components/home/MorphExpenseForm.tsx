"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getAllowanceAfter } from "@/lib/dayLedger";
import { getDaysInMonth } from "@/lib/utils";
import type { CategoryId, CategoryMeta } from "@/types";

/**
 * Only the parts of a screen's ledger this form actually reads. Home and
 * Month both satisfy it structurally, so neither has to be cast.
 */
export interface FormLedger {
  month: number;
  year: number;
  /** Budget left after spending AND the recurring still to come; negative
   *  when over. What "then ₹X a day" is worked out from. */
  free: number;
  daysRemaining: number;
  categories: CategoryMeta[];
  colors: Record<string, string>;
  categoryName: (id: CategoryId) => string;
}

export interface FormDraft {
  category: CategoryId;
  amount: number;
  remark: string;
  day: number;
  month: number;
  year: number;
}

export interface FormSeed {
  /** Bumped on every open, so tapping the same chip twice starts a clean
   *  draft instead of reviving the last one. */
  nonce: number;
  /** The `data-es-origin` of the element this form grew out of. */
  origin: string;
  category: CategoryId;
  amount: string;
  remark: string;
  day: number;
  month: number;
  year: number;
  /** Set when editing an existing expense. */
  editId?: string;
  /** The text the origin element shows, drawn as the morph's ghost. */
  label: string;
  /** Corner radius of the origin element, so the morph starts the right shape. */
  radius: number;
  /** True when the origin sits on paper (the Add pill, a receipt row) rather
   *  than being a coloured chip — decides the ghost label's colour. */
  onPaper: boolean;
}

interface MorphExpenseFormProps {
  seed: FormSeed | null;
  open: boolean;
  ledger: FormLedger;
  symbol: string;
  formatCurrency: (n: number) => string;
  onClose: () => void;
  onSave: (draft: FormDraft, editId?: string) => void;
  onDelete: (editId: string) => void;
}

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];
const CLOSED: Insets = { top: 0, right: 0, bottom: 0, left: 0, width: 0, height: 0 };

/**
 * The clip has to be pinned to the origin *before* the browser paints,
 * otherwise the panel shows fully open for one frame and then snaps down to
 * the chip — a flash of colour over the whole screen. `useEffect` runs after
 * paint, so measuring has to happen in a layout effect. On the server there
 * is nothing to measure, and `useLayoutEffect` warns there, so fall back.
 */
const useMeasureEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The panel's colour before it opens: paper when it grew out of the Add
 *  pill or a receipt line, the category's own colour when it grew out of a
 *  chip that was already that colour. */
/*
 * Timing. The morph used to run 620ms open / 500ms close on curves that
 * overshot — and an overshooting clip-path spends its tail pushing the edges
 * past the panel where nothing shows, so it read as a slow stop. Measured
 * under a 4x CPU throttle it took ~800–900ms to settle. These are the usual
 * container-transform figures: a decelerating open, a quicker accelerating
 * close, no overshoot.
 */
const OPEN_MS = 420;
const CLOSE_CLIP_MS = 300;
const EASE_OPEN = "cubic-bezier(.22,1,.36,1)";
const EASE_CLOSE = "cubic-bezier(.45,0,.2,1)";
/** How long after closing the fold-back has fully finished — parents wait
 *  this long before clearing the seed, so the timers can't drift from the CSS. */
export const MORPH_CLOSE_MS = 360;
/** Fired when a new spend is saved from the dock's plus. */
export const LOGGED_EVENT = "es:logged";

/** The clip for a given origin rectangle. */
function clipFor(i: Insets, radius: number): string {
  return `inset(${i.top.toFixed(1)}px ${i.right.toFixed(1)}px ${i.bottom.toFixed(1)}px ${i.left.toFixed(1)}px round ${radius}px)`;
}

/**
 * The form that grows out of whatever you tapped.
 *
 * A bottom sheet always slides up from the same place, which tells you
 * nothing about where it came from. This panel is clipped to the exact
 * rectangle of the chip, pill or receipt row you pressed and then unclipped
 * to full size, so the thing you touched visibly becomes the thing you are
 * filling in — and folds back into it when you leave. The panel takes the
 * category's colour, so the whole screen tells you what you are logging
 * without a word of label.
 */
export function MorphExpenseForm({
  seed,
  open,
  ledger,
  symbol,
  formatCurrency,
  onClose,
  onSave,
  onDelete,
}: MorphExpenseFormProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const chipRowRef = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<Insets>(CLOSED);

  const [category, setCategory] = useState<CategoryId>(seed?.category ?? "");
  const [amount, setAmount] = useState(seed?.amount ?? "0");
  const [remark, setRemark] = useState(seed?.remark ?? "");
  const [day, setDay] = useState(seed?.day ?? 1);
  const [month, setMonth] = useState(seed?.month ?? ledger.month);
  const [year, setYear] = useState(seed?.year ?? ledger.year);
  const [pop, setPop] = useState(0);

  const seedKey = seed ? seed.nonce : null;
  const lastSeedKey = useRef<number | null>(null);

  /** Measure the origin element against the panel, in panel-local px. */
  const measure = useCallback((origin: string): Insets | null => {
    const panel = panelRef.current;
    if (!panel) return null;
    const el = document.querySelector<HTMLElement>(`[data-es-origin="${CSS.escape(origin)}"]`);
    if (!el) return null;
    const p = panel.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    // Clamp: an origin that sits outside the panel would give a negative
    // inset, which clips to nothing instead of to a sliver.
    return {
      top: Math.max(0, b.top - p.top),
      right: Math.max(0, p.right - b.right),
      bottom: Math.max(0, p.bottom - b.bottom),
      left: Math.max(0, b.left - p.left),
      width: b.width,
      height: b.height,
    };
  }, []);

  // A new seed means a fresh open: reset the draft and pin the clip to the
  // origin before the panel is allowed to expand.
  useMeasureEffect(() => {
    if (!seed || seedKey === lastSeedKey.current) return;
    lastSeedKey.current = seedKey;
    setCategory(seed.category);
    setAmount(seed.amount);
    setRemark(seed.remark);
    setDay(seed.day);
    setMonth(seed.month);
    setYear(seed.year);
    const next = measure(seed.origin);
    if (!next) return;
    setInsets(next);

    // Pin the clip to the new origin WITHOUT animating there.
    //
    // This is the whole bug: the panel keeps the clip of whatever it last
    // grew out of, and the closed state carries a clip-path transition. So
    // moving it to the new origin was itself a half-second animation, and
    // the open transition began a frame later from wherever that had got
    // to — which is to say, from the previous chip. Tapping the same chip
    // twice looked right only because there was nothing to move.
    //
    // React writes this same value on the next render, so suppressing the
    // transition for one synchronous write is enough: it just makes the
    // browser's starting point the element we are actually growing from.
    const panel = panelRef.current;
    if (panel) {
      const restore = panel.style.transition;
      panel.style.transition = "none";
      panel.style.clipPath = clipFor(next, seed.radius);
      // The colour and the veil need pinning for the same reason the clip
      // does: both carry transitions, so without this the panel would fade
      // from the PREVIOUS origin's colour (or veil) while it grows.
      panel.style.background = ledger.colors[seed.category] ?? "var(--ink-3)";
      const veil = veilRef.current;
      const veilRestore = veil?.style.transition ?? "";
      if (veil) {
        veil.style.transition = "none";
        veil.style.opacity = seed.onPaper ? "1" : "0";
      }
      void panel.offsetHeight;
      panel.style.transition = restore;
      if (veil) veil.style.transition = veilRestore;
    }
  }, [seed, seedKey, measure, ledger.colors]);

  // On close, re-measure: the origin may have shifted while the form was
  // open (a new row printed above it, the quick-log row re-ordered).
  useMeasureEffect(() => {
    if (open || !seed) return;
    const next = measure(seed.origin);
    if (next) setInsets(next);
  }, [open, seed, measure]);

  // Open on the chosen category, not on the start of the alphabet: the row
  // scrolls so the active chip is centred, once per open so it never fights
  // the user's own scrolling.
  useEffect(() => {
    const row = chipRowRef.current;
    if (!open || !row) return;
    const el = row.querySelector<HTMLElement>('[data-es-active="true"]');
    if (!el) return;
    // Instant: this runs as the morph starts, while the contents are still
    // invisible, so a smooth scroll was only a second animation competing
    // with the morph for the main thread.
    row.scrollTo({
      left: Math.max(0, el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2),
      behavior: "auto",
    });
  }, [open, seedKey]);

  const press = useCallback((k: string) => {
    setAmount((a) => {
      if (k === "⌫") return a.length > 1 ? a.slice(0, -1) : "0";
      if (k === ".") return a.includes(".") ? a : `${a}.`;
      if (a === "0") return k;
      const [, dec] = a.split(".");
      if (a.replace(".", "").length >= 9) return a;
      if (dec !== undefined && dec.length >= 2) return a;
      return a + k;
    });
    setPop((p) => p + 1);
  }, []);

  // Escape closes, and the keypad accepts the physical keyboard too.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === ".") press(".");
      else if (e.key === "Backspace") press("⌫");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, press]);

  const value = Number.parseFloat(amount) || 0;
  const color = ledger.colors[category] ?? "var(--ink-3)";
  const label = ledger.categoryName(category);

  const amountText = useMemo(() => {
    const [int, dec] = amount.split(".");
    const grouped = Number(int || 0).toLocaleString("en-IN");
    return dec !== undefined ? `${grouped}.${dec}` : grouped;
  }, [amount]);

  // What a day looks like after this is logged — shown live as you type, so
  // the cost of the spend is visible before you commit to it.
  const after = getAllowanceAfter(ledger.free, ledger.daysRemaining, value);
  const afterLine =
    ledger.daysRemaining <= 0
      ? "LAST DAY OF THE MONTH"
      : after >= 0
        ? `THEN ${formatCurrency(Math.floor(after))} A DAY FOR ${ledger.daysRemaining} DAYS`
        : "THIS TAKES YOU PAST YOUR MONTH";

  const dayOptions = useMemo(() => {
    const now = new Date();
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return [
      { key: "today", label: "Today", d: now.getDate(), m: now.getMonth() + 1, y: now.getFullYear() },
      { key: "yesterday", label: "Yesterday", d: y.getDate(), m: y.getMonth() + 1, y: y.getFullYear() },
    ];
  }, []);

  const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const radius = seed?.radius ?? 12;
  const clip = open ? "inset(0px 0px 0px 0px round 28px)" : clipFor(insets, radius);

  const paperStart = seed?.onPaper ?? false;

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "var(--scrim)",
          opacity: open ? 1 : 0,
          pointerEvents: open ? "auto" : "none",
          transition: "opacity .3s",
          zIndex: 50,
        }}
      />

      <div
        ref={panelRef}
        // A sheet over the page: a drag inside it is never a month swipe.
        data-no-month-swipe=""
        role="dialog"
        aria-modal={open}
        aria-label={seed?.editId ? `Edit ${label}` : `New ${label} expense`}
        style={{
          position: "fixed",
          left: "50%",
          transform: "translateX(-50%)",
          width: "min(100% - 16px, 414px)",
          top: 96,
          bottom: `calc(12px + env(safe-area-inset-bottom, 0px))`,
          borderRadius: 28,
          // Always the category colour. Animating the background from paper
          // to colour while the clip grew repainted the whole panel every
          // frame — the + button's morph dropped frames; a chip's, which has
          // no colour to change, didn't. A paper origin is covered by the
          // veil below instead, and fading that is an opacity change.
          background: color,
          color: "var(--on-cat)",
          visibility: seed ? "visible" : "hidden",
          zIndex: 60,
          clipPath: clip,
          // Background still eases when you switch category inside the open
          // form; it doesn't change during the morph itself.
          transition: open
            ? `clip-path ${OPEN_MS}ms ${EASE_OPEN}, background .25s ease`
            : `clip-path ${CLOSE_CLIP_MS}ms ${EASE_CLOSE}`,
        }}
      >
        {/* Paper veil: what the + (or any paper origin) looks like, laid over
            the colour and faded out as the panel grows — and back in as it
            folds away, so it lands as the button it came from. */}
        <div
          ref={veilRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "var(--card)",
            opacity: open || !paperStart ? 0 : 1,
            transition: open ? "opacity .22s ease-out" : `opacity .18s ${CLOSE_CLIP_MS - 180}ms ease-in`,
            pointerEvents: "none",
          }}
        />
        {/* The ghost: whatever the origin itself showed, held in place
            until the panel has grown past it. The dock's Add is a glyph
            and not words, so the ghost has to be the glyph — a text "+"
            at label size is visibly smaller than the button's own and
            jumps on the first frame. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: insets.left,
            top: insets.top,
            width: insets.width,
            height: insets.height,
            display: "grid",
            placeItems: "center",
            fontSize: 14,
            fontWeight: 650,
            whiteSpace: "nowrap",
            color: paperStart ? "var(--ink)" : "var(--on-cat)",
            opacity: open ? 0 : 1,
            transition: open ? "opacity .1s" : `opacity .14s ${CLOSE_CLIP_MS - 140}ms`,
          }}
        >
          {seed?.origin === "ADD" ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          ) : (
            seed?.label
          )}
        </div>

        <div
          style={{
            height: "100%",
            boxSizing: "border-box",
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            opacity: open ? 1 : 0,
            transform: open ? "none" : "scale(.96)",
            transformOrigin: `${(insets.left + insets.width / 2).toFixed(0)}px ${(insets.top + insets.height / 2).toFixed(0)}px`,
            transition: open
              ? `opacity .2s .1s, transform .36s .06s ${EASE_OPEN}`
              : "opacity .1s, transform .2s",
            pointerEvents: open ? "auto" : "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 18, fontWeight: 650, letterSpacing: "-0.3px" }}>
              {seed?.editId ? `Edit · ${label}` : label}
            </span>
            <span style={{ flex: 1 }} />
            {seed?.editId && (
              <button
                type="button"
                className="es-btn es-press"
                onClick={() => onDelete(seed.editId as string)}
                style={{
                  height: 38,
                  padding: "0 14px",
                  borderRadius: 19,
                  background: "var(--on-cat-strong)",
                  color: "var(--on-cat)",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Delete
              </button>
            )}
            <button
              type="button"
              className="es-btn es-press"
              onClick={onClose}
              aria-label="Close"
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "var(--on-cat-strong)",
                display: "grid",
                placeItems: "center",
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div
            ref={chipRowRef}
            className="es-scroll"
            style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 -18px", padding: "0 18px" }}
          >
            {ledger.categories.map((c) => {
              const on = c.id === category;
              return (
                <button
                  key={c.id}
                  type="button"
                  className="es-btn"
                  data-es-active={on ? "true" : undefined}
                  onClick={() => setCategory(c.id)}
                  aria-pressed={on}
                  style={{
                    flex: "none",
                    height: 34,
                    padding: "0 13px",
                    borderRadius: 10,
                    border: "1.5px solid var(--on-cat-edge)",
                    background: on ? "var(--on-cat)" : "transparent",
                    color: on ? color : "var(--on-cat)",
                    fontSize: 13,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    transition: "background .25s, color .25s",
                  }}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                display: "flex",
                alignItems: "flex-start",
                animation: `${pop % 2 ? "es-pop-a" : "es-pop-b"} .32s cubic-bezier(.3,1.5,.5,1)`,
              }}
            >
              <span className="es-display" style={{ fontSize: 30, fontWeight: 700, margin: "10px 3px 0 0", opacity: 0.85 }}>
                {symbol}
              </span>
              <span
                className="es-display"
                style={{
                  fontSize: "clamp(48px, 17vw, 76px)",
                  lineHeight: 1,
                  fontStretch: "92%",
                  letterSpacing: "-2.5px",
                  opacity: value > 0 ? 1 : 0.45,
                }}
              >
                {amountText}
              </span>
            </span>
            <span
              className="es-mono"
              style={{ fontSize: 11, letterSpacing: "1.2px", opacity: 0.85, textAlign: "center" }}
            >
              {afterLine}
            </span>
          </div>

          <input
            value={remark}
            className="es-on-cat"
            onChange={(e) => setRemark(e.target.value)}
            placeholder="What was it? (optional)"
            aria-label="Note"
            style={{
              height: 46,
              boxSizing: "border-box",
              padding: "0 14px",
              borderRadius: 14,
              border: "none",
              outline: "none",
              background: "var(--on-cat-soft)",
              color: "var(--on-cat)",
              fontSize: 15,
              fontWeight: 500,
            }}
          />

          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {dayOptions.map((o) => {
              const on = day === o.d && month === o.m && year === o.y;
              return (
                <button
                  key={o.key}
                  type="button"
                  className="es-btn"
                  onClick={() => {
                    setDay(o.d);
                    setMonth(o.m);
                    setYear(o.y);
                  }}
                  aria-pressed={on}
                  style={{
                    height: 34,
                    padding: "0 14px",
                    borderRadius: 999,
                    background: on ? "var(--on-cat)" : "var(--on-cat-soft)",
                    color: on ? color : "var(--on-cat)",
                    fontSize: 13,
                    fontWeight: 600,
                    transition: "background .2s",
                  }}
                >
                  {o.label}
                </button>
              );
            })}
            <input
              type="date"
              value={dateValue}
              aria-label="Pick a date"
              onChange={(e) => {
                const [yy, mm, dd] = e.target.value.split("-").map(Number);
                if (!yy || !mm || !dd) return;
                setYear(yy);
                setMonth(mm);
                setDay(Math.min(dd, getDaysInMonth(mm, yy)));
              }}
              style={{
                height: 34,
                padding: "0 10px",
                borderRadius: 999,
                border: "none",
                outline: "none",
                background: "var(--on-cat-soft)",
                color: "var(--on-cat)",
                fontSize: 13,
                fontWeight: 600,
                colorScheme: "dark",
              }}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className="es-btn es-key es-display"
                onClick={() => press(k)}
                aria-label={k === "⌫" ? "Delete last digit" : k}
                style={{
                  height: "clamp(44px, 6.4vh, 54px)",
                  borderRadius: 15,
                  background: "var(--on-cat-dim)",
                  color: "var(--on-cat)",
                  fontSize: 24,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                {k}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="es-btn es-press"
            disabled={value <= 0}
            onClick={() => {
              onSave({ category, amount: value, remark: remark.trim(), day, month, year }, seed?.editId);
              // A new spend folds back into the dock's plus, which then shows
              // a tick for a moment. Edits fold back into their row instead.
              if (!seed?.editId && seed?.origin === "ADD") window.dispatchEvent(new Event(LOGGED_EVENT));
            }}
            style={{
              height: 56,
              borderRadius: 17,
              background: "var(--ink)",
              color: "var(--paper)",
              fontSize: 16,
              fontWeight: 700,
              textAlign: "center",
              opacity: value > 0 ? 1 : 0.55,
              transition: "opacity .2s",
            }}
          >
            {value <= 0
              ? "Enter an amount"
              : seed?.editId
                ? "Save changes"
                : `Log ${symbol}${amountText}`}
          </button>
        </div>
      </div>
    </>
  );
}
