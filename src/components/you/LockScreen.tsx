"use client";

import { useState } from "react";
import { usePinLock } from "@/hooks/usePinLock";
import { SubScreen } from "./SubScreen";
import { Padlock, PinPad } from "./PinPad";
import { ActionRow, Btn, ControlRow, Group, Note, Said, Segmented, Sheet, Slip } from "./parts";

const TIMEOUTS = [
  { value: 30, label: "30S" },
  { value: 60, label: "1M" },
  { value: 300, label: "5M" },
  { value: 600, label: "10M" },
] as const;
type Timeout = (typeof TIMEOUTS)[number]["value"];
type Mode = "check-change" | "check-off" | "new" | "again";

const PROMPT: Record<Mode, string> = {
  "check-change": "Current PIN",
  "check-off": "Current PIN",
  new: "Choose a PIN",
  again: "Once more",
};

function away(s: number): string {
  return s < 60 ? `${s} seconds` : `${s / 60} minute${s === 60 ? "" : "s"}`;
}

/**
 * The PIN.
 *
 * Changing or removing it asks for the current one first — the old screen
 * did not, so anyone handed an unlocked phone could turn the lock off for
 * good. Those checks count against the same attempt limit as the lock
 * screen, so this is not a side door for guessing either.
 */
export function LockScreen() {
  const { isEnabled, timeout, setupPin, disablePin, updateTimeout, verifyPin } = usePinLock();
  const [mode, setMode] = useState<Mode | null>(null);
  const [first, setFirst] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const start = (m: Mode) => {
    setSaid(null);
    setWrong(null);
    setFirst("");
    setMode(m);
  };

  const onPin = async (pin: string) => {
    setWrong(null);
    if (mode === "check-change" || mode === "check-off") {
      const ok = await verifyPin(pin);
      if (ok === "locked-out") {
        setMode(null);
        return setSaid("Too many wrong tries. Wait a moment, or sign in again.");
      }
      if (!ok) return setWrong("That is not the current PIN.");
      if (mode === "check-off") {
        disablePin();
        setMode(null);
        return setSaid("The lock is off.");
      }
      return setMode("new");
    }
    if (mode === "new") {
      setFirst(pin);
      return setMode("again");
    }
    if (mode === "again") {
      if (pin !== first) {
        setFirst("");
        setMode("new");
        return setWrong("Those did not match. Choose it again.");
      }
      await setupPin(pin, timeout as Timeout);
      setMode(null);
      setSaid(isEnabled ? "PIN changed." : "The lock is on.");
    }
  };

  return (
    <SubScreen title="PIN lock">
      <Slip pad="22px 16px 18px">
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Padlock closed={isEnabled} />
          <div style={{ flex: 1 }}>
            <div className="es-display" style={{ fontSize: 30, lineHeight: 1 }}>
              {isEnabled ? "Locked" : "Unlocked"}
            </div>
            <p style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "6px 0 0" }}>
              {isEnabled ? `Asks for your PIN after ${away(timeout)} away` : "Anyone with this phone can open the app"}
            </p>
          </div>
        </div>
        {!isEnabled && (
          <Btn kind="ink" onClick={() => start("new")} style={{ width: "100%", marginTop: 18 }}>
            Set a PIN
          </Btn>
        )}
      </Slip>

      {isEnabled && (
        <Group>
          <ControlRow label="Lock after">
            <Segmented label="Lock after" value={timeout as Timeout} onPick={(t) => updateTimeout(t)} options={TIMEOUTS} />
          </ControlRow>
          <ActionRow label="Change PIN" onClick={() => start("check-change")} />
          <ActionRow label="Turn off" tone="danger" arrow={false} onClick={() => start("check-off")} />
        </Group>
      )}

      {said && <Said tone={said.startsWith("Too many") ? "err" : "ok"}>{said}</Said>}
      <Note style={{ padding: "0 4px", margin: 0 }}>Private to this phone. Not your sign-in, and not synced.</Note>

      <Sheet open={mode !== null} onClose={() => setMode(null)} title={mode ? PROMPT[mode] : ""}>
        {/* Keyed by step, so each step starts from four empty rings. */}
        {mode && <PinPad key={mode} onDone={onPin} error={wrong} />}
      </Sheet>
    </SubScreen>
  );
}

