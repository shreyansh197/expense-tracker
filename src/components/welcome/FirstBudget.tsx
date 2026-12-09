"use client";

import { useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";
import { fromMinor, toMinor } from "@/lib/money";
import { AmountField, Btn } from "@/components/you/parts";
import "@/components/paper/paper.css";

/**
 * The one question, asked once, right after the account exists.
 *
 * Everything on Home is worked out from it, so it is worth a screen of its
 * own — and nothing else is. The old flow asked for a "salary" inside the
 * sign-in card, then asked again for a budget four screens into a tour.
 * Currency sits beside the number because the symbol is part of the answer.
 */
export function FirstBudget({ onDone }: { onDone: () => void }) {
  const { settings, updateSettings } = useSettings();
  const { user } = useAuth();
  const [code, setCode] = useState<string>(settings.currency || "INR");
  const [value, setValue] = useState("");
  const [picking, setPicking] = useState(false);
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_CURRENCIES[0];
  const amount = Number.parseFloat(value);
  const ok = Number.isFinite(amount) && amount > 0;
  const first = user?.name?.trim().split(/\s+/)[0];

  const save = () => {
    const updates: { currency?: string; salary?: number } = {};
    if (code !== settings.currency) updates.currency = code;
    if (ok) updates.salary = fromMinor(toMinor(amount));
    if (Object.keys(updates).length) void updateSettings(updates);
    onDone();
  };

  return (
    <div className="es-home" style={{ position: "fixed", inset: 0, zIndex: 60, minHeight: 0, overflowY: "auto" }}>
      <main
        className="es-page-in"
        style={{
          minHeight: "100%",
          maxWidth: 440,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          padding: "calc(28px + env(safe-area-inset-top, 0px)) 24px calc(22px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
          {first ? `HELLO, ${first.toUpperCase()}` : "ONE QUESTION"}
        </p>
        <h1
          className="es-display"
          style={{ margin: "clamp(24px, 8vh, 64px) 0 8px", fontSize: 36, lineHeight: 1.04, letterSpacing: "-1.2px", fontWeight: 600 }}
        >
          How much can you
          <br />
          spend this month?
        </h1>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, color: "var(--ink-3)", maxWidth: 340 }}>
          Everything you&apos;d be happy to see go — rent and bills included. You can change it any time.
        </p>

        <AmountField label="Monthly budget" symbol={meta.symbol} value={value} onChange={setValue} autoFocus onEnter={save} placeholder="40000" />

        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="es-btn"
            aria-expanded={picking}
            onClick={() => setPicking((p) => !p)}
            style={{ fontSize: 13.5, color: "var(--ink-3)", padding: "6px 0" }}
          >
            In {meta.label} · <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>change</span>
          </button>
          {picking && (
            <div className="es-stagger" role="radiogroup" aria-label="Currency" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {SUPPORTED_CURRENCIES.map((c) => {
                const on = c.code === code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className="es-btn es-press es-mono"
                    onClick={() => {
                      setCode(c.code);
                      setPicking(false);
                    }}
                    style={{
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 10,
                      fontSize: 12,
                      letterSpacing: "1px",
                      background: on ? "var(--ink)" : "var(--card)",
                      color: on ? "var(--paper)" : "var(--ink-2)",
                    }}
                  >
                    {c.symbol} {c.code}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ flex: 1, minHeight: 28 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Btn kind="ink" onClick={save} disabled={!ok}>
            {ok ? "Start" : "Type an amount"}
          </Btn>
          <Btn onClick={save}>I&apos;ll set it later</Btn>
        </div>
      </main>
    </div>
  );
}
