"use client";

import { useMemo } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useHistoricalData } from "@/hooks/useHistoricalData";
import { useUIStore } from "@/stores/uiStore";
import { getAllCategories, DEFAULT_CATEGORIES_META } from "@/lib/categories";
import { homeColor } from "@/components/home/palette";
import { addMoney } from "@/lib/money";
import { SubScreen } from "./SubScreen";
import type { CategoryId } from "@/types";

/** Where the cap's tick sits on the track, so going over has somewhere to go. */
const TICK = 70;
const LOOKBACK = 6;

/**
 * Categories, and what each one usually costs.
 *
 * The rule under a name is the six-month average against its cap, drawn
 * with the same hairline and tick the Month screen measures with. Past
 * the tick is a cap that has never been kept to — which is worth seeing
 * before setting another one.
 */
export function CategoriesScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { currentMonth, currentYear } = useUIStore();
  const hist = useHistoricalData(currentMonth, currentYear, LOOKBACK);

  const caps = settings.categoryBudgets ?? {};
  const hidden = settings.hiddenDefaults ?? [];
  const shown = useMemo(
    () => getAllCategories(settings.customCategories ?? [], hidden),
    [settings.customCategories, hidden],
  );

  /** What each category has taken a month, averaged over the window. */
  const average = useMemo(() => {
    const out: Record<string, number> = {};
    const months = hist.months.length || 1;
    for (const m of hist.months) {
      for (const [id, total] of Object.entries(m.categoryBreakdown ?? {})) {
        out[id] = addMoney(out[id] ?? 0, total);
      }
    }
    for (const id of Object.keys(out)) out[id] = out[id] / months;
    return out;
  }, [hist.months]);

  const setCap = (id: CategoryId, label: string) => {
    const typed = window.prompt(`Monthly cap for ${label}`, String(caps[id] ?? ""));
    if (typed === null) return;
    const next = { ...caps };
    const v = Number(typed.replace(/[^\d]/g, ""));
    if (typed.trim() === "" || !Number.isFinite(v) || v <= 0) delete next[id];
    else next[id] = v;
    void updateSettings({ categoryBudgets: next });
  };

  const unhide = (id: CategoryId) =>
    void updateSettings({ hiddenDefaults: hidden.filter((h) => h !== id) });

  const hiddenMeta = DEFAULT_CATEGORIES_META.filter((c) => hidden.includes(c.id));

  return (
    <SubScreen title="Categories">
      <section>
        <div className="es-perf" />
        <div style={{ background: "var(--card)", padding: "13px 16px 10px", borderRadius: "0 0 6px 6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <p className="es-grp" style={{ margin: 0 }}>
              Cap · {LOOKBACK}-month average
            </p>
            <p className="es-grp" style={{ margin: 0 }}>
              Tick = cap
            </p>
          </div>
          <p style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--ink-3)", margin: "7px 0 2px" }}>
            The rule under each name is what you usually spend. Past the tick is a cap you have
            never kept to, which is worth knowing before you set another one.
          </p>

          {shown.map((c) => {
            const cap = caps[c.id] ?? 0;
            const avg = average[c.id] ?? 0;
            const fill = cap > 0 ? Math.min(100, (TICK * avg) / cap) : Math.min(62, (avg / 5000) * 62);
            return (
              <div key={c.id} style={{ padding: "10px 0 11px", borderTop: "1px dashed var(--rule-2)" }}>
                <button
                  type="button"
                  className="es-btn"
                  onClick={() => setCap(c.id, c.label)}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", background: "none" }}
                >
                  <span
                    style={{ width: 9, height: 9, borderRadius: 5, flex: "none", background: homeColor(c.id, c) }}
                  />
                  <span style={{ flex: 1, fontSize: 14, textAlign: "left" }}>{c.label}</span>
                  {cap > 0 ? (
                    <span className="es-mono" style={{ fontSize: 14 }}>
                      {formatCurrency(cap)}
                    </span>
                  ) : (
                    <span style={{ fontSize: 13, color: "var(--ink-4)" }}>no cap</span>
                  )}
                </button>
                <div style={{ position: "relative", height: 2, background: "var(--rule-2)", margin: "9px 0 0 19px" }}>
                  <span
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      height: 2,
                      width: `${fill}%`,
                      background: cap > 0 ? homeColor(c.id, c) : "var(--rule)",
                    }}
                  />
                  {cap > 0 && (
                    <span
                      style={{ position: "absolute", top: -4, left: `${TICK}%`, width: 1, height: 10, background: "var(--ink)" }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {hiddenMeta.length > 0 && (
        <section>
          <div className="es-perf" />
          <div style={{ background: "var(--card)", padding: "13px 16px 10px", borderRadius: "0 0 6px 6px" }}>
            <p className="es-grp" style={{ margin: 0 }}>
              Hidden from the form
            </p>
            {hiddenMeta.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 42,
                  borderTop: "1px dashed var(--rule-2)",
                  marginTop: 7,
                }}
              >
                <span style={{ width: 9, height: 9, borderRadius: 5, background: "var(--rule)" }} />
                <span style={{ flex: 1, fontSize: 14, color: "var(--ink-3)" }}>{c.label}</span>
                <button type="button" className="es-btn es-mono es-grp" onClick={() => unhide(c.id)} style={{ background: "none", margin: 0 }}>
                  Show
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </SubScreen>
  );
}
