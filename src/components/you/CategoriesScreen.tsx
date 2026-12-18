"use client";

import { useMemo, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useHistoricalData } from "@/hooks/useHistoricalData";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { useExpenses } from "@/hooks/useExpenses";
import { useUIStore } from "@/stores/uiStore";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { db } from "@/lib/db";
import { getAllCategories, DEFAULT_CATEGORIES_META, MAX_CATEGORY_NAME } from "@/lib/categories";
import { CATEGORY_SWATCHES, categoryId, nextSwatch } from "@/lib/categorySwatches";
import { homeColor } from "@/components/home/palette";
import { addMoney } from "@/lib/money";
import type { CategoryMeta } from "@/types";
import { SubScreen } from "./SubScreen";
import { withTombstone } from "@/lib/settingsRepair";
import { ActionRow, AmountField, Btn, Field, Group, Note, Said, Sheet, SheetActions, Stat } from "./parts";

/** Where the cap's tick sits on the track, so going over has somewhere to go. */
const TICK = 70;
const LOOKBACK = 6;
const MAX_NAME = MAX_CATEGORY_NAME;

type Editing = { kind: "new" } | { kind: "edit"; meta: CategoryMeta; custom: boolean };

/**
 * Categories, and what each one usually costs.
 *
 * Each row is the category, its six-month average, and its cap — with the
 * same hairline and tick the Month screen measures with underneath, so a
 * cap that has never been kept to shows as a line running past its tick.
 * Tap one to rename, recolour, cap or hide it; add one from the foot.
 */
export function CategoriesScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { currentMonth, currentYear } = useUIStore();
  const hist = useHistoricalData(currentMonth, currentYear, LOOKBACK);
  const { updateExpense } = useExpenses(currentMonth, currentYear);
  const wid = getActiveWorkspaceId();

  const caps = useMemo(() => settings.categoryBudgets ?? {}, [settings.categoryBudgets]);
  const hidden = useMemo(() => settings.hiddenDefaults ?? [], [settings.hiddenDefaults]);
  const custom = useMemo(() => settings.customCategories ?? [], [settings.customCategories]);
  const shown = useMemo(() => getAllCategories(custom, hidden), [custom, hidden]);
  const hiddenMeta = DEFAULT_CATEGORIES_META.filter((c) => hidden.includes(c.id));

  const average = useMemo(() => {
    const out: Record<string, number> = {};
    const months = hist.months.length || 1;
    for (const m of hist.months) {
      for (const [id, total] of Object.entries(m.categoryBreakdown ?? {})) out[id] = addMoney(out[id] ?? 0, total);
    }
    for (const id of Object.keys(out)) out[id] = out[id] / months;
    return out;
  }, [hist.months]);

  /** How many live entries are filed under each category, ever. */
  const counts = useDexieQuery(
    async () => {
      if (!wid) return {} as Record<string, number>;
      const out: Record<string, number> = {};
      await db.expenses
        .where("workspaceId")
        .equals(wid)
        .each((e) => {
          if (!e.deletedAt) out[e.category] = (out[e.category] ?? 0) + 1;
        });
      return out;
    },
    [wid],
    {} as Record<string, number>,
  );

  const deletedWithEntries = hiddenMeta.filter((c) => (counts[c.id] ?? 0) > 0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const capped = shown.filter((c) => (caps[c.id] ?? 0) > 0).length;

  return (
    <SubScreen title="Categories">
      <Stat label="In use" value={shown.length} caption={capped > 0 ? `${capped} with a monthly cap` : "No caps set yet"} />
      <Group label="In use" aside={`${shown.length} · ${capped} capped`}>
        {shown.length === 0 && <Note>No categories yet. Add your own.</Note>}
        {shown.map((c) => {
          const cap = caps[c.id] ?? 0;
          const avg = average[c.id] ?? 0;
          const fill = cap > 0 ? Math.min(100, (TICK * avg) / cap) : 0;
          const over = cap > 0 && avg > cap;
          const color = homeColor(c.id, c);
          return (
            <button
              key={c.id}
              type="button"
              className="es-srow"
              onClick={() => {
                setSaid(null);
                setEditing({ kind: "edit", meta: c, custom: custom.some((x) => x.id === c.id) });
              }}
              style={{ flexDirection: "column", alignItems: "stretch", gap: 8, padding: "12px 0" }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 11 }}>
                <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, flex: "none", background: color }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14.5 }}>{c.label}</span>
                  <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 1 }}>
                    {avg > 0 ? `${formatCurrency(Math.round(avg))} a month` : "Not used lately"}
                  </span>
                </span>
                <span className={cap > 0 ? "es-mono" : undefined} style={{ fontSize: 13, color: cap > 0 ? (over ? "var(--over)" : "var(--ink)") : "var(--ink-4)" }}>
                  {cap > 0 ? formatCurrency(cap) : "No cap"}
                </span>
                <span className="es-arr" aria-hidden="true">
                  →
                </span>
              </span>
              {cap > 0 && (
                <span aria-hidden="true" style={{ position: "relative", height: 2, background: "var(--rule-2)", marginLeft: 21, display: "block" }}>
                  <span style={{ position: "absolute", left: 0, top: 0, height: 2, width: `${fill}%`, background: over ? "var(--over)" : color, transition: "width .5s cubic-bezier(.22,1,.36,1)" }} />
                  <span style={{ position: "absolute", top: -4, left: `${TICK}%`, width: 1, height: 10, background: "var(--ink)" }} />
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          className="es-srow"
          onClick={() => {
            setSaid(null);
            setEditing({ kind: "new" });
          }}
          style={{ gap: 11, color: "var(--ink)" }}
        >
          <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: "1.5px dashed var(--ink-4)", display: "grid", placeItems: "center", marginLeft: -6, flex: "none" }}>
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 1.5v9M1.5 6h9" />
            </svg>
          </span>
          <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>New category</span>
        </button>
      </Group>

      {said && <Said tone="ok">{said}</Said>}

      {/* Only built-ins the person used and then deleted: their past entries
          still carry them, so they can come back. A new account starts with
          none of the built-ins, and never-used ones are not listed (they
          read as old categories that could not be removed); the setup form
          and New category offer them as ideas instead. */}
      {deletedWithEntries.length > 0 && (
        <Group label="Deleted, still on past entries" aside={`${deletedWithEntries.length}`}>
          {deletedWithEntries.map((c) => (
            <div key={c.id} className="es-srow">
              <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, flex: "none", boxShadow: "inset 0 0 0 1.5px var(--ink-4)" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14.5, color: "var(--ink-3)" }}>{c.label}</span>
                {shown.some((v) => v.label.toLowerCase() === c.label.toLowerCase()) && (
                  <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-4)" }}>You have your own</span>
                )}
              </span>
              <Btn small disabled={shown.some((v) => v.label.toLowerCase() === c.label.toLowerCase())} label={`Restore ${c.label}`} onClick={() => void updateSettings({ hiddenDefaults: hidden.filter((h) => h !== c.id) })}>
                Restore
              </Btn>
            </div>
          ))}
        </Group>
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing?.kind === "edit" ? editing.meta.label : "New category"}>
        {editing && (
          <CategoryForm
            key={editing.kind === "edit" ? editing.meta.id : "new"}
            editing={editing}
            all={[...shown, ...hiddenMeta]}
            custom={custom}
            cap={editing.kind === "edit" ? caps[editing.meta.id] : undefined}
            average={editing.kind === "edit" ? average[editing.meta.id] ?? 0 : 0}
            entries={editing.kind === "edit" ? counts[editing.meta.id] ?? 0 : 0}
            canHide={shown.length > 1}
            moveTo={shown.filter((c) => editing.kind !== "edit" || c.id !== editing.meta.id)}
            onMove={async (from, to) => {
              if (!wid) return;
              const ids = await db.expenses
                .where("workspaceId")
                .equals(wid)
                .filter((e) => !e.deletedAt && e.category === from)
                .primaryKeys();
              for (const id of ids) await updateExpense(String(id), { category: to });
            }}
            onDone={(patch, message) => {
              void updateSettings(patch);
              setEditing(null);
              setSaid(message);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Sheet>
    </SubScreen>
  );
}

function CategoryForm({
  editing,
  all,
  custom,
  cap,
  average,
  entries,
  canHide,
  moveTo,
  onMove,
  onDone,
  onCancel,
}: {
  editing: Editing;
  all: CategoryMeta[];
  custom: CategoryMeta[];
  cap?: number;
  average: number;
  entries: number;
  canHide: boolean;
  /** Where a deleted category's entries can go. */
  moveTo: CategoryMeta[];
  onMove: (from: string, to: string) => Promise<void>;
  onDone: (patch: Parameters<ReturnType<typeof useSettings>["updateSettings"]>[0], message: string) => void;
  onCancel: () => void;
}) {
  const { settings } = useSettings();
  const { symbol, formatCurrency } = useCurrency();
  const isNew = editing.kind === "new";
  const ownName = isNew || editing.custom;
  const meta = editing.kind === "edit" ? editing.meta : null;

  const [name, setName] = useState(meta?.label ?? "");
  const [color, setColor] = useState(meta?.color ?? nextSwatch(custom.map((c) => c.color)));
  const [capText, setCapText] = useState(cap ? String(cap) : "");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const caps = settings.categoryBudgets ?? {};
  const hidden = settings.hiddenDefaults ?? [];

  const save = () => {
    const label = name.trim();
    if (ownName) {
      if (!label) return setError("Give it a name.");
      const taken = all.find((c) => c.id !== meta?.id && c.label.toLowerCase() === label.toLowerCase());
      if (taken) return setError(`${taken.label} already exists.`);
    }
    const v = Number(capText);
    if (capText && (!Number.isFinite(v) || v < 0)) return setError("That cap is not a number.");
    const id = meta?.id ?? categoryId(label);
    const nextCaps = { ...caps };
    if (v > 0) nextCaps[id] = v;
    else delete nextCaps[id];

    if (isNew) {
      onDone(
        { customCategories: [...custom, { id, label, color, bgColor: `${color}20`, icon: "Tag" }], categoryBudgets: nextCaps },
        `Added ${label}.`,
      );
    } else if (editing.custom) {
      onDone(
        {
          customCategories: custom.map((c) => (c.id === id ? { ...c, label, color, bgColor: `${color}20` } : c)),
          categoryBudgets: nextCaps,
        },
        `Saved ${label}.`,
      );
    } else {
      onDone({ categoryBudgets: nextCaps }, v > 0 ? `${meta?.label} is capped at ${formatCurrency(v)}.` : `${meta?.label} has no cap.`);
    }
  };

  const isCustom = editing.kind === "edit" && editing.custom;
  const needsHome = isCustom && entries > 0;
  const targetLabel = moveTo.find((c) => c.id === target)?.label;

  const remove = async () => {
    if (!meta || moving) return;
    // The row's own line already says to pick a category first.
    if (needsHome && !target) return;
    if (!armed) return setArmed(true);
    const nextCaps = { ...caps };
    delete nextCaps[meta.id];
    if (isCustom) {
      if (needsHome && target) {
        setMoving(true);
        try {
          await onMove(meta.id, target);
        } catch {
          setMoving(false);
          return setError("Could not move its entries. Nothing was deleted.");
        }
      }
      onDone(
        {
          // An entry still arriving from another phone stays filed here;
          // the tombstone stops repair recreating the category for it.
          dismissedRecurringSuggestions: withTombstone(settings.dismissedRecurringSuggestions, "category", meta.id),
          customCategories: custom.filter((c) => c.id !== meta.id),
          categories: settings.categories.filter((c) => c !== meta.id),
          categoryBudgets: nextCaps,
        },
        needsHome && targetLabel ? `Deleted ${meta.label}. Its entries are in ${targetLabel} now.` : `Deleted ${meta.label}.`,
      );
    } else {
      onDone(
        { hiddenDefaults: [...hidden, meta.id], categoryBudgets: nextCaps },
        entries > 0 ? `Deleted ${meta.label}. Restore it any time below.` : `Deleted ${meta.label}.`,
      );
    }
  };

  return (
    <>
      {ownName && <Field label="Name" value={name} onChange={setName} maxLength={MAX_NAME} autoFocus={isNew} placeholder="Pets, Gym, Gifts…" onEnter={save} />}

      {ownName && (
        <div style={{ marginTop: 16 }}>
          <span className="es-grp" style={{ display: "block", margin: "0 0 8px" }}>
            Colour
          </span>
          <div role="radiogroup" aria-label="Colour" style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {CATEGORY_SWATCHES.map(({ hex: sw, name: swName }) => {
              const on = sw.toLowerCase() === color.toLowerCase();
              return (
                <button
                  key={sw}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={swName}
                  onClick={() => setColor(sw)}
                  className="es-press"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    border: "none",
                    cursor: "pointer",
                    background: sw,
                    boxShadow: on ? "0 0 0 2px var(--card), 0 0 0 4px var(--ink)" : "none",
                    display: "grid",
                    placeItems: "center",
                    transition: "box-shadow .2s",
                  }}
                >
                  {on && (
                    <svg className="es-tick" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--on-cat)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 8.5l3.2 3.2L13 4.8" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <AmountField label="Monthly cap" symbol={symbol} value={capText} onChange={setCapText} autoFocus={!ownName} onEnter={save} />
      <Note>{average > 0 ? `Usually ${formatCurrency(Math.round(average))} a month. Empty means no cap.` : "Empty means no cap."}</Note>

      {error && <Said tone="err">{error}</Said>}

      <SheetActions>
        <Btn kind="ink" onClick={save} style={{ flex: 1 }}>
          {isNew ? "Add category" : "Save"}
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </SheetActions>

      {!isNew && (
        <div style={{ marginTop: 18, borderTop: "1px dashed var(--rule-2)", paddingTop: 10 }}>
          {!isCustom && !canHide ? (
            <Note>The last category in the form cannot be deleted.</Note>
          ) : (
            <>
              {needsHome && (
                <>
                  <span className="es-grp" style={{ display: "block", margin: "0 0 8px" }}>
                    Move its {entries} {entries === 1 ? "entry" : "entries"} to
                  </span>
                  <div role="radiogroup" aria-label="Move its entries to" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    {moveTo.map((c) => {
                      const on = c.id === target;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          className="es-press"
                          onClick={() => {
                            setTarget(c.id);
                            setArmed(false);
                            setError(null);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            height: 34,
                            padding: "0 12px",
                            borderRadius: 17,
                            cursor: "pointer",
                            fontSize: 13,
                            fontWeight: on ? 700 : 500,
                            color: on ? "var(--paper)" : "var(--ink)",
                            background: on ? "var(--ink)" : "transparent",
                            border: `1px solid ${on ? "var(--ink)" : "var(--edge)"}`,
                          }}
                        >
                          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: homeColor(c.id, c) }} />
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              <ActionRow
                tone="danger"
                arrow={false}
                label={moving ? `Moving ${entries} entries…` : armed ? "Tap again to delete" : "Delete category"}
                sub={
                  isCustom
                    ? needsHome
                      ? targetLabel
                        ? `Its entries move to ${targetLabel}, then it is gone.`
                        : "Pick a category above for its entries."
                      : "Nothing is filed here, so nothing else changes."
                    : entries > 0
                      ? "Built in, so past entries keep it. Restore it any time."
                      : "Nothing is filed here, so nothing else changes."
                }
                onClick={() => void remove()}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}

