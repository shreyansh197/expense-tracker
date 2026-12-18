"use client";

import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AffordSheet, type AskDraft } from "@/components/afford/AffordSheet";
import { SPEND_EVENT, type SpendLogged } from "@/components/wishlist/WishBoughtPrompt";
import { getAllowanceAfter } from "@/lib/dayLedger";
import { addMoney } from "@/lib/money";
import { getDaysInMonth, SUPPORTED_CURRENCIES } from "@/lib/utils";
import { useCurrency } from "@/hooks/useCurrency";
import type { CategoryId, CategoryMeta } from "@/types";
import { useLayoutTier, useShortLandscape } from "@/hooks/useLayoutTier";
import { MAX_ENTRY_AMOUNT, MAX_REMARK_LENGTH } from "@/lib/entryLimits";
import { useAddCategory } from "@/hooks/useAddCategory";
import { MAX_CATEGORY_NAME, fallbackCategory } from "@/lib/categories";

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
  daysCounted: number;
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
  /**
   * "Should I?" — the form's second exit, which asks the month about this
   * amount instead of logging it. On wherever the form opens (Today, Month,
   * You, Work: the dock's plus is on every screen); a screen can switch it
   * off. Only ever offered for a new spend dated this month.
   */
  canAskMonth?: boolean;
}

interface Insets {
  /** Where the origin sits, in panel-local px — may be outside the panel
   *  (the dock's plus sits below its bottom edge). */
  top: number;
  left: number;
  width: number;
  height: number;
  /** The panel's own size, to work out the scale. */
  pw: number;
  ph: number;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];
const CLOSED: Insets = { top: 0, left: 0, width: 0, height: 0, pw: 1, ph: 1 };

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
 * How it moves. The panel used to grow by animating clip-path. Nothing in
 * WebKit runs a clip-path animation off the main thread: every frame
 * repainted the whole card, and any render landing at the same moment —
 * the screen behind re-rendering because the form opened — stalled it. On
 * an iPhone in Low Power Mode (30fps, slower cores) that read as a stutter.
 *
 * Now the colour is its own layer, scaled from the rectangle you tapped
 * to the card with a transform, and everything else only fades. Transforms
 * and opacity run on the compositor, so the growth keeps its frames even
 * while React is busy. The corners are counter-scaled so the layer starts
 * with the origin's own rounding; that one property eases on the main
 * thread, and if a frame is late only the corners lag, never the growth.
 *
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

/**
 * The corners the colour layer needs while it sits on the origin: the
 * layer is scaled down unevenly, so its radius is scaled up by the same
 * amounts to land on screen as the origin's own corners.
 */
function cornersFor(i: Insets, radius: number): string {
  const sx = Math.max(0.01, i.width / i.pw);
  const sy = Math.max(0.01, i.height / i.ph);
  return `${(radius / sx).toFixed(1)}px / ${(radius / sy).toFixed(1)}px`;
}

/** The transform that lays the full-size colour layer over the origin. */
function shapeFor(i: Insets): string {
  const sx = Math.max(0.01, i.width / i.pw);
  const sy = Math.max(0.01, i.height / i.ph);
  return `translate(${i.left.toFixed(1)}px, ${i.top.toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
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
  canAskMonth = true,
}: MorphExpenseFormProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const chipRowRef = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState<Insets>(CLOSED);
  /** An iPad (700pt and wider): one wide card, the keypad beside the
   *  amount instead of under it. */
  const wide = useLayoutTier() !== "phone";
  /** A phone held sideways: wide enough for the two-up card, far too short for its full height. */
  const short = useShortLandscape();

  const [picked, setCategory] = useState<CategoryId>(seed?.category ?? "");
  // No categories yet (a new account): the chips give way to "Other", chosen,
  // and "+ New category". A spend is saved to Other and can be moved later.
  const noCategories = ledger.categories.length === 0 && !seed?.editId;
  const category = picked || (noCategories ? fallbackCategory([]) : "");
  const [amount, setAmount] = useState(seed?.amount ?? "0");
  const [remark, setRemark] = useState(seed?.remark ?? "");
  const [day, setDay] = useState(seed?.day ?? 1);
  const [month, setMonth] = useState(seed?.month ?? ledger.month);
  const [year, setYear] = useState(seed?.year ?? ledger.year);
  const [pop, setPop] = useState(0);
  /** The amount being asked about, once "Should I?" is pressed. Held here,
   *  not by the screen, so every screen's form can ask. */
  const [askDraft, setAskDraft] = useState<(AskDraft & { draft: FormDraft }) | null>(null);
  /** The answer sheet reads the whole month, so it is only mounted once it
   *  has been asked for, not on every screen the form sits under. */
  const [askMounted, setAskMounted] = useState(false);

  const seedKey = seed ? seed.nonce : null;
  const lastSeedKey = useRef<number | null>(null);
  /**
   * The seed the panel has been let open for. Parents open the form in one
   * render (seed and open together); the panel first draws itself shut over
   * the origin, then a frame later lets itself open. Keeping that second
   * step in here means only the form re-renders for it, not the whole
   * screen behind — that re-render used to land right on the animation's
   * first frames.
   */
  const [expandedFor, setExpandedFor] = useState<number | null>(null);
  const shown = open && seedKey !== null && expandedFor === seedKey;
  /**
   * A fresh seed that has not been let open yet: the colour layer jumps to
   * the new origin, the new colour and the new veil with no transition, so
   * the growth starts from the element just tapped and not from wherever
   * the last one folded back into.
   */
  const fresh = seedKey !== null && expandedFor !== seedKey;

  /** Measure the origin element against the panel, in panel-local px. */
  const measure = useCallback((origin: string): Insets | null => {
    const panel = panelRef.current;
    if (!panel) return null;
    const el = document.querySelector<HTMLElement>(`[data-es-origin="${CSS.escape(origin)}"]`);
    if (!el) return null;
    const p = panel.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return {
      top: b.top - p.top,
      left: b.left - p.left,
      width: b.width,
      height: b.height,
      pw: p.width || 1,
      ph: p.height || 1,
    };
  }, []);

  // A new seed means a fresh open: reset the draft and measure the origin
  // before the panel is allowed to expand.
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
    const key = seedKey;
    // Let it open two frames on: one to draw it shut over the origin, the
    // next to flip it so the browser animates between the two.
    const letOpen = () => requestAnimationFrame(() => requestAnimationFrame(() => setExpandedFor(key)));
    if (!next) {
      letOpen();
      return;
    }
    setInsets(next);

    letOpen();
  }, [seed, seedKey, measure]);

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
      if (Number.parseFloat(a + k) > MAX_ENTRY_AMOUNT) return a;
      if (dec !== undefined && dec.length >= 2) return a;
      return a + k;
    });
    setPop((p) => p + 1);
  }, []);

  const saveRef = useRef<() => void>(() => {});

  // Closing without saving asks first when a note was typed: an amount is
  // three taps to redo, a sentence is not.
  const { confirm } = useConfirm();
  const asking = useRef(false);
  const noteRef = useRef({ now: remark, was: seed?.remark ?? "" });
  useEffect(() => {
    noteRef.current = { now: remark, was: seed?.remark ?? "" };
  });
  const requestClose = useCallback(async () => {
    if (asking.current) return;
    const { now, was } = noteRef.current;
    if (now.trim() !== "" && now.trim() !== was.trim()) {
      asking.current = true;
      const ok = await confirm({
        title: "Discard this entry?",
        message: "The note you typed hasn't been saved.",
        confirmLabel: "Discard",
        cancelLabel: "Keep Editing",
        variant: "danger",
      });
      asking.current = false;
      if (!ok) return;
    }
    onClose();
  }, [confirm, onClose]);

  // Escape closes, and the keypad accepts the physical keyboard too. On an
  // iPad with a keyboard, Return logs it and ⌘1–8 picks a category.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // The discard question is up: the keyboard is its, not the form's.
      if (asking.current) return;
      if (e.key === "Escape") {
        void requestClose();
        return;
      }
      // Return logs it — but not on a focused button (Close, a category),
      // where Return means "press this".
      const target = e.target as HTMLElement | null;
      if (e.key === "Enter" && !e.shiftKey && target?.tagName !== "BUTTON") {
        e.preventDefault();
        saveRef.current();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && /^[1-8]$/.test(e.key)) {
        const c = ledger.categories[Number(e.key) - 1];
        if (c) {
          e.preventDefault();
          setCategory(c.id);
        }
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
  }, [open, requestClose, press, ledger.categories]);

  const value = Number.parseFloat(amount) || 0;
  const color = ledger.colors[category] ?? "var(--ink-3)";
  const label = ledger.categoryName(category);

  const { currency: currencyCode } = useCurrency();
  const locale = SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode)?.locale ?? "en-IN";
  const amountText = useMemo(() => {
    const [int, dec] = amount.split(".");
    const grouped = Number(int || 0).toLocaleString(locale);
    return dec !== undefined ? `${grouped}.${dec}` : grouped;
  }, [amount, locale]);

  // What a day looks like after this is logged — shown live as you type, so
  // the cost of the spend is visible before you commit to it.
  // An edit already counts in `free`: put the old amount back before taking the new one.
  const wasHere = seed?.editId && seed.month === ledger.month && seed.year === ledger.year ? Number.parseFloat(seed.amount) || 0 : 0;
  const after = getAllowanceAfter(addMoney(ledger.free, wasHere), ledger.daysCounted, value);
  const afterLine =
    ledger.daysCounted <= 1
      ? "LAST DAY OF THE MONTH"
      : after >= 0
        ? `THEN ${formatCurrency(Math.floor(after))} A DAY FOR ${ledger.daysCounted} DAYS`
        : "THIS TAKES YOU PAST YOUR MONTH";

  // The iPad card says it as a before-and-after: "Leaves ₹896 a day, down
  // ₹16 from ₹912", with a ring for how much of the day's figure is left.
  const before = getAllowanceAfter(ledger.free, ledger.daysCounted, 0);
  const impact =
    ledger.daysCounted <= 1
      ? { head: "Last day of the month", sub: "Nothing left to share out", share: 0 }
      : after < 0
        ? {
            head: "Takes you past your month",
            sub: before > 0 ? `${formatCurrency(Math.floor(before))} a day before this` : "The month is already over its budget",
            share: 0,
          }
        : {
            head: `Leaves ${formatCurrency(Math.floor(after))} a day`,
            sub:
              value <= 0
                ? `for the ${ledger.daysCounted} days left`
                : Math.floor(after) > Math.floor(before)
                  ? `up ${formatCurrency(Math.floor(after) - Math.floor(before))} from ${formatCurrency(Math.floor(before))}`
                  : `down ${formatCurrency(Math.max(0, Math.floor(before) - Math.floor(after)))} from ${formatCurrency(Math.floor(before))}`,
            share: before > 0 ? Math.max(0, Math.min(1, after / before)) : 0,
          };

  const canSave = value > 0 && !!category;
  const save = () => {
    if (value <= 0 || !category) return;
    onSave({ category, amount: value, remark: remark.trim().slice(0, MAX_REMARK_LENGTH), day, month, year }, seed?.editId);
    // A new spend folds back into the dock's plus, which then shows
    // a tick for a moment. Edits fold back into their row instead.
    if (!seed?.editId && seed?.origin === "ADD") window.dispatchEvent(new Event(LOGGED_EVENT));
    // Any new spend, from any screen: the wishlist listens, to ask whether
    // this was something on it (WishBoughtPrompt).
    if (!seed?.editId) {
      window.dispatchEvent(new CustomEvent<SpendLogged>(SPEND_EVENT, { detail: { amount: value, remark: remark.trim().slice(0, MAX_REMARK_LENGTH), category, month, year } }));
    }
  };
  useEffect(() => {
    saveRef.current = save;
  });

  // The month is only asked about the month it is in: a spend back-dated
  // into last month has no "this month" to weigh against.
  const now = new Date();
  const thisMonth = month === now.getMonth() + 1 && year === now.getFullYear();
  const canAsk = canAskMonth && !seed?.editId && value > 0 && thisMonth;
  const ask = () => {
    if (!canAsk) return;
    const draft: FormDraft = { category, amount: value, remark: remark.trim().slice(0, MAX_REMARK_LENGTH), day, month, year };
    setAskMounted(true);
    setAskDraft({ amount: value, category, remark: draft.remark, label, draft });
    // Straight out, without the "discard this note?" question: the note
    // travels with the question and comes back if it is logged after all.
    onClose();
  };
  const askButton = canAsk ? (
    <button
      type="button"
      className="es-btn es-press"
      onClick={ask}
      aria-label={`Should I spend ${symbol}${amountText}? Ask the month first`}
      style={{ height: 36, padding: "0 14px", borderRadius: 12, background: "var(--on-cat-soft)", color: "var(--on-cat)", fontSize: 13.5, fontWeight: 650, flex: "none" }}
    >
      Should I? →
    </button>
  ) : null;

  const dayOptions = useMemo(() => {
    const now = new Date();
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return [
      { key: "today", label: "Today", d: now.getDate(), m: now.getMonth() + 1, y: now.getFullYear() },
      { key: "yesterday", label: "Yesterday", d: y.getDate(), m: y.getMonth() + 1, y: y.getFullYear() },
    ];
  }, []);

  const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const shape = shown ? "none" : shapeFor(insets);
  const originRadius = seed?.radius ?? 12;
  const cardRadius = wide ? "34px 34px 34px 12px" : "28px";

  const paperStart = seed?.onPaper ?? false;

  return (
    <>
      <div
        aria-hidden="true"
        onClick={requestClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "var(--scrim)",
          opacity: shown ? 1 : 0,
          pointerEvents: shown ? "auto" : "none",
          transition: "opacity .3s",
          zIndex: 50,
        }}
      />

      <div
        ref={panelRef}
        // A sheet over the page: a drag inside it is never a month swipe.
        data-no-month-swipe=""
        role="dialog"
        aria-modal={shown}
        aria-label={seed?.editId ? `Edit ${label}` : `New ${label} expense`}
        style={{
          position: "fixed",
          left: "50%",
          ...(wide
            ? {
                // The wide card sits in the middle of the window: there is
                // no thumb reaching up from the bottom edge on an iPad.
                transform: "translate(-50%, -50%)",
                top: "50%",
                width: "min(100% - 48px, 780px)",
                height: "min(100dvh - 48px, 646px)",
                // Short window (a phone held sideways): the card is the screen.
                ...(short ? { top: 8, transform: "translateX(-50%)", height: "calc(100dvh - 16px)", width: "min(100% - 16px, 780px)" } : {}),
              }
            : {
                transform: "translateX(-50%)",
                width: "min(100% - 16px, 414px)",
                top: 96,
                bottom: `calc(12px + env(safe-area-inset-bottom, 0px))`,
              }),
          color: "var(--on-cat)",
          visibility: seed ? "visible" : "hidden",
          zIndex: 60,
          // Nothing clips this box any more, so it must not catch taps
          // while it is shut or folding away.
          pointerEvents: shown ? "auto" : "none",
        }}
      >
        {/* The colour: the card's whole size, scaled down onto the origin
            and back up. Always the category colour — the paper look of a
            paper origin is the veil inside it, faded as an opacity. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: shown ? cardRadius : cornersFor(insets, originRadius),
            background: color,
            overflow: "hidden",
            transformOrigin: "0 0",
            transform: shape,
            willChange: "transform",
            boxShadow: wide && shown ? "0 34px 90px rgba(0,0,0,.4)" : "none",
            // Background still eases when you switch category inside the
            // open form; it doesn't change during the morph itself.
            transition: fresh
              ? "none"
              : shown
                ? `transform ${OPEN_MS}ms ${EASE_OPEN}, border-radius ${OPEN_MS}ms ${EASE_OPEN}, background .25s ease, box-shadow .3s`
                : `transform ${CLOSE_CLIP_MS}ms ${EASE_CLOSE}, border-radius ${CLOSE_CLIP_MS}ms ${EASE_CLOSE}, box-shadow .15s`,
          }}
        >
        {/* Paper veil: what the + (or any paper origin) looks like, laid over
            the colour and faded out as the panel grows — and back in as it
            folds away, so it lands as the button it came from. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "var(--card)",
            opacity: shown || !paperStart ? 0 : 1,
            transition: fresh ? "none" : shown ? "opacity .22s ease-out" : `opacity .18s ${CLOSE_CLIP_MS - 180}ms ease-in`,
            pointerEvents: "none",
          }}
        />
        </div>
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
            opacity: shown ? 0 : 1,
            transition: shown ? "opacity .1s" : `opacity .14s ${CLOSE_CLIP_MS - 140}ms`,
          }}
        >
          {seed?.origin === "ADD" ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          ) : (
            seed?.label
          )}
        </div>

        {wide ? (
        <div
          className={short ? "es-form-wide" : undefined}
          style={{
            height: "100%",
            boxSizing: "border-box",
            padding: short ? "14px 20px 14px" : "24px 28px 22px",
            display: "flex",
            flexDirection: "column",
            gap: short ? 10 : 16,
            overflowY: short ? "auto" : undefined,
            position: "relative",
            opacity: shown ? 1 : 0,
            transform: shown ? "none" : "scale(.96)",
            transformOrigin: `${(insets.left + insets.width / 2).toFixed(0)}px ${(insets.top + insets.height / 2).toFixed(0)}px`,
            transition: shown ? `opacity .2s .12s, transform .36s .06s ${EASE_OPEN}` : "opacity .1s, transform .2s",
            pointerEvents: shown ? "auto" : "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: 1, fontSize: 22, fontWeight: 700, letterSpacing: "-0.3px" }}>
              {seed?.editId ? `Edit · ${label}` : label}
            </span>
            <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".14em", opacity: 0.92 }}>
              {new Date(year, month - 1, day).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" }).toUpperCase()}
              {dayOptions[0].d === day && dayOptions[0].m === month && dayOptions[0].y === year ? " · TODAY" : ""}
            </span>
            {seed?.editId && (
              <button
                type="button"
                className="es-btn es-press"
                onClick={() => onDelete(seed.editId as string)}
                style={{ height: 40, padding: "0 14px", borderRadius: 20, background: "var(--on-cat-strong)", color: "var(--on-cat)", fontSize: 13, fontWeight: 600 }}
              >
                Delete
              </button>
            )}
            <button
              type="button"
              className="es-btn es-press"
              onClick={requestClose}
              aria-label="Close"
              style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--on-cat-strong)", display: "grid", placeItems: "center" }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {noCategories ? (
            <FirstCategory onAdded={setCategory} category={category} />
          ) : (
          <div role="radiogroup" aria-label="Category" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {ledger.categories.map((c) => {
              const on = c.id === category;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className="es-btn"
                  onClick={() => setCategory(c.id)}
                  style={{
                    height: 34,
                    padding: "0 12px",
                    borderRadius: 17,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    background: on ? "var(--on-cat)" : "var(--on-cat-soft)",
                    color: on ? color : "var(--on-cat)",
                    fontSize: 13,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    transition: "background .25s, color .25s",
                  }}
                >
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: on ? color : "var(--on-cat)" }} />
                  {c.label}
                </button>
              );
            })}
          </div>
          )}

          <div style={{ flex: 1, minHeight: short ? 232 : 0, display: "flex", gap: 26 }}>
            <div className="es-log-left" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                  <span className="es-display" style={{ fontSize: 36, marginTop: 22, opacity: 0.85 }}>
                    {symbol}
                  </span>
                  {/* A real field, so Scribble writes straight into it and a
                      keyboard types into it; the keys beside it do the same. */}
                  <input
                    value={amount === "0" ? "" : amountText}
                    placeholder="0"
                    inputMode="decimal"
                    aria-label="Amount"
                    className="es-display es-on-cat es-amount-input"
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9.]/g, "");
                      const [i = "", ...rest] = raw.split(".");
                      const dec = rest.length ? `.${rest.join("").slice(0, 2)}` : "";
                      const next = `${i.replace(/^0+(?=\d)/, "").slice(0, 9)}${dec}`;
                      setAmount(next === "" || next === "." ? "0" : next);
                      setPop((n) => n + 1);
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: "none",
                      outline: "none",
                      background: "transparent",
                      color: "var(--on-cat)",
                      fontSize: "clamp(56px, min(11vw, 15vh), 132px)",
                      lineHeight: 1,
                      fontStretch: "92%",
                      letterSpacing: "-3px",
                      padding: 0,
                    }}
                  />
                </span>
                <span className="es-log-hint" style={{ fontSize: 12.5, opacity: 0.92 }}>Apple Pencil? Write the amount right here.</span>
              </label>

              <div className="es-log-impact" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 14, background: "var(--on-cat-soft)" }}>
                <svg width="26" height="26" viewBox="0 0 100 100" aria-hidden="true" style={{ flex: "none" }}>
                  <circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="14" />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="14"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${(impact.share * 100).toFixed(1)} 100`}
                    transform="rotate(-90 50 50)"
                    style={{ transition: "stroke-dasharray .3s" }}
                  />
                </svg>
                <span style={{ fontSize: 13.5, lineHeight: 1.35, flex: 1 }}>
                  <span style={{ fontWeight: 600 }}>{impact.head}</span>
                  <span> · {impact.sub}</span>
                </span>
                {askButton}
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".14em", opacity: 0.92 }}>
                  WHAT WAS IT
                </span>
                <input
                  value={remark}
                  maxLength={MAX_REMARK_LENGTH}
                  enterKeyHint="done"
                  className="es-on-cat"
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="Optional"
                  style={{ height: 48, boxSizing: "border-box", padding: "0 14px", borderRadius: 14, border: "none", outline: "none", background: "var(--on-cat-soft)", color: "var(--on-cat)", fontSize: 15 }}
                />
              </label>

            </div>

            <div style={{ width: "min(330px, 44%)", flex: "none", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gridAutoRows: "1fr", gap: 8 }}>
              {KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="es-btn es-key"
                  onClick={() => press(k)}
                  aria-label={k === "⌫" ? "Delete last digit" : k}
                  style={{ borderRadius: 16, background: "var(--on-cat-dim)", color: "var(--on-cat)", fontSize: 24, fontWeight: 500, textAlign: "center" }}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* The day sits beside the Log button: on a short landscape
              window the left side has no room to spare, this row always does. */}
          <div role="group" aria-label="Day" className="es-log-days" style={{ display: "flex", gap: 8, alignItems: "center", flex: "none" }}>
              {dayOptions.map((o) => {
                const on = day === o.d && month === o.m && year === o.y;
                return (
                  <button
                    key={o.key}
                    type="button"
                    className="es-btn"
                    aria-pressed={on}
                    onClick={() => {
                      setDay(o.d);
                      setMonth(o.m);
                      setYear(o.y);
                    }}
                    style={{ height: 58, padding: "0 16px", borderRadius: 18, background: on ? "var(--on-cat)" : "var(--on-cat-soft)", color: on ? color : "var(--on-cat)", fontSize: 14, fontWeight: on ? 700 : 600 }}
                  >
                    {o.label}
                  </button>
                );
              })}
              <label style={{ position: "relative", height: 58, padding: "0 16px", borderRadius: 18, background: "var(--on-cat-soft)", display: "inline-flex", alignItems: "center", fontSize: 14, fontWeight: 600 }}>
                Pick a day
                <input
                  type="date"
                  value={dateValue}
                  aria-label="Pick a day"
                  onChange={(e) => {
                    const [yy, mm, dd] = e.target.value.split("-").map(Number);
                    if (!yy || !mm || !dd) return;
                    setYear(yy);
                    setMonth(mm);
                    setDay(Math.min(dd, getDaysInMonth(mm, yy)));
                  }}
                  style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", colorScheme: "dark" }}
                />
              </label>
            </div>
            <button
              type="button"
              className="es-btn es-press"
              disabled={!canSave}
              onClick={save}
              style={{ flex: 1, minWidth: 0, height: 58, padding: "0 16px", borderRadius: 18, background: "var(--on-cat)", color, fontSize: 17, fontWeight: 700, textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", opacity: canSave ? 1 : 0.6, transition: "opacity .2s" }}
            >
              {!category ? "Add a category first" : value <= 0 ? "Enter an amount" : seed?.editId ? "Save changes" : `Log ${symbol}${amountText} to ${label}`}
            </button>
            <span className="es-log-keys" style={{ fontSize: 12, lineHeight: 1.5, opacity: 0.92 }}>
              Return logs it · Esc closes
              <br />
              ⌘1–8 picks a category
            </span>
          </div>
        </div>
        ) : (
        <div
          style={{
            height: "100%",
            boxSizing: "border-box",
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            position: "relative",
            opacity: shown ? 1 : 0,
            transform: shown ? "none" : "scale(.96)",
            transformOrigin: `${(insets.left + insets.width / 2).toFixed(0)}px ${(insets.top + insets.height / 2).toFixed(0)}px`,
            transition: shown
              ? `opacity .2s .12s, transform .36s .06s ${EASE_OPEN}`
              : "opacity .1s, transform .2s",
            pointerEvents: shown ? "auto" : "none",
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
              onClick={requestClose}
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
                strokeWidth="2.7"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {noCategories ? (
            <FirstCategory onAdded={setCategory} category={category} />
          ) : (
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
          )}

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
              style={{ fontSize: 11, letterSpacing: "1.2px", opacity: 0.92, textAlign: "center" }}
            >
              {afterLine}
            </span>
            {askButton && <span style={{ marginTop: 10 }}>{askButton}</span>}
          </div>

          <input
            enterKeyHint="done"
            value={remark}
            maxLength={MAX_REMARK_LENGTH}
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
                // Drawn 34 tall like the chips beside it, but 44 to the
                // finger: a clear 5pt border carries the difference.
                height: 44,
                boxSizing: "border-box",
                margin: "-5px",
                padding: "0 5px",
                borderRadius: 999,
                border: "5px solid transparent",
                backgroundClip: "padding-box",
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
            disabled={!canSave}
            onClick={save}
            style={{
              height: 56,
              borderRadius: 17,
              background: "var(--ink)",
              color: "var(--paper)",
              fontSize: 16,
              fontWeight: 700,
              textAlign: "center",
              opacity: canSave ? 1 : 0.55,
              transition: "opacity .2s",
            }}
          >
            {!category
              ? "Add a category first"
              : value <= 0
              ? "Enter an amount"
              : seed?.editId
                ? "Save changes"
                : `Log ${symbol}${amountText}`}
          </button>
        </div>
        )}
      </div>
      {askMounted && (
        <AffordSheet
          draft={askDraft}
          money={(n) => formatCurrency(Math.round(n))}
          onClose={() => setAskDraft(null)}
          onLog={() => {
            const a = askDraft;
            setAskDraft(null);
            if (a) onSave(a.draft);
          }}
        />
      )}
    </>
  );
}

/**
 * What the category chips become when there are none: "Other", chosen (a
 * spend with nowhere to go is saved there and can be moved later), and a
 * "+ New category" that opens a name field instead.
 */
function FirstCategory({ onAdded, category }: { onAdded: (id: string) => void; category: CategoryId }) {
  const add = useAddCategory();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const submit = () => {
    const r = add(name);
    if ("error" in r) {
      setError(r.error);
      return;
    }
    setError(null);
    setName("");
    onAdded(r.id);
  };
  return (
    <div className="es-first-cat" role="group" aria-label="Category">
      <p style={{ margin: "0 0 8px", fontSize: 14, lineHeight: 1.4 }}>No categories yet, so this saves to Other. You can move it later.</p>
      <div role="radiogroup" aria-label="Category" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button
          type="button"
          role="radio"
          aria-checked={!!category}
          className="es-btn"
          style={{ minHeight: 44, padding: "0 16px", borderRadius: 14, background: "var(--on-cat)", color: "var(--ink)", fontSize: 15, fontWeight: 700 }}
        >
          Other
        </button>
        <button
          type="button"
          className="es-btn es-press"
          aria-expanded={asking}
          onClick={() => setAsking((v) => !v)}
          style={{ minHeight: 44, padding: "0 16px", borderRadius: 14, border: "1.5px dashed var(--on-cat-edge)", color: "var(--on-cat)", fontSize: 15, fontWeight: 650 }}
        >
          + New category
        </button>
      </div>
      {asking && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                submit();
              }
            }}
            aria-label="Category name"
            placeholder="Food, Rent, Pets…"
            maxLength={MAX_CATEGORY_NAME}
            style={{ flex: 1, minWidth: 0, height: 44, padding: "0 12px", borderRadius: 12, border: "1.5px solid var(--on-cat-edge)", background: "var(--on-cat-soft)", color: "var(--on-cat)", fontSize: 16, fontFamily: "inherit" }}
          />
          <button
            type="button"
            className="es-btn es-press"
            onClick={submit}
            style={{ height: 44, padding: "0 16px", borderRadius: 12, background: "var(--on-cat)", color: "var(--ink)", fontSize: 14, fontWeight: 700 }}
          >
            Add
          </button>
        </div>
      )}
      {error && (
        <p role="alert" style={{ margin: "6px 0 0", fontSize: 13 }}>
          {error}
        </p>
      )}
    </div>
  );
}
