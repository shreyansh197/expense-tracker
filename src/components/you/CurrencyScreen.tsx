"use client";

import { useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { SUPPORTED_CURRENCIES, formatCurrency } from "@/lib/utils";
import { SubScreen } from "./SubScreen";
import { Btn, Choice, ControlRow, Group, Note, Said, Sheet, SheetActions, Stat, Switch } from "./parts";

const SAMPLE = 500;

/**
 * The currency the ledger is shown in.
 *
 * Switching does not convert anything — the one change in Settings that can
 * quietly make every number wrong. So picking a different one opens a sheet
 * that shows, in figures, what is about to happen, before anything does.
 */
export function CurrencyScreen() {
  const { settings, updateSettings } = useSettings();
  const current = settings.currency ?? "INR";
  const [pending, setPending] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const converting = settings.multiCurrencyEnabled ?? false;
  const meta = (code: string) => SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_CURRENCIES[0];
  const name = (code: string) => meta(code).label.replace(/\s*\(.*\)$/, "");

  return (
    <SubScreen title="Currency">
      <Stat label="Shown in" value={`${meta(current).symbol} ${current}`} caption={name(current)} />
      <Group label="Every amount is shown in">
        <div role="radiogroup" aria-label="Currency">
          {SUPPORTED_CURRENCIES.map((c) => (
            <Choice
              key={c.code}
              on={current === c.code}
              onPick={() => {
                setSaid(null);
                if (c.code !== current) setPending(c.code);
              }}
              value={
                <span className="es-mono" style={{ color: "var(--ink-2)" }}>
                  {c.symbol} {c.code}
                </span>
              }
            >
              {name(c.code)}
            </Choice>
          ))}
        </div>
      </Group>

      {said && <Said tone="ok">{said}</Said>}

      {/* Only for someone who turned it on in the old settings: it is still
          live in the totals, and this is the only way back out of it. */}
      {converting && (
        <Group label="Other currencies">
          <ControlRow label="Convert at today's rate" sub="Only imported entries carry their own currency">
            <Switch on={converting} label="Convert other currencies" onToggle={() => void updateSettings({ multiCurrencyEnabled: false })} />
          </ControlRow>
        </Group>
      )}

      <Sheet open={pending !== null} onClose={() => setPending(null)} title={pending ? `Switch to ${name(pending)}?` : ""}>
        {pending && (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, margin: "26px 0 18px" }}>
              <span className="es-display" style={{ fontSize: 34, color: "var(--ink-4)" }}>
                {formatCurrency(SAMPLE, current)}
              </span>
              <svg width="26" height="14" viewBox="0 0 26 14" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M1 7h22M17 1l6 6-6 6" />
              </svg>
              <span className="es-display" style={{ fontSize: 34 }}>
                {formatCurrency(SAMPLE, pending)}
              </span>
            </div>
            <p style={{ fontSize: 14.5, textAlign: "center", margin: 0, fontWeight: 600 }}>Nothing is converted.</p>
            <Note style={{ textAlign: "center" }}>Every amount and your budget keep their numbers and change their sign.</Note>
            <SheetActions>
              <Btn
                kind="ink"
                style={{ flex: 1 }}
                onClick={() => {
                  void updateSettings({ currency: pending });
                  setSaid(`Showing everything in ${meta(pending).code}.`);
                  setPending(null);
                }}
              >
                Switch to {meta(pending).code}
              </Btn>
              <Btn onClick={() => setPending(null)}>Keep {meta(current).code}</Btn>
            </SheetActions>
          </>
        )}
      </Sheet>
    </SubScreen>
  );
}
