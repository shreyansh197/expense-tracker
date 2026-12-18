"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { authFetch } from "@/lib/authClient";
import { SubScreen } from "./SubScreen";
import { ActionRow, Btn, Field, Group, Note, Pill, Said, Sheet, SheetActions, Stat } from "./parts";

const PENDING_CODES = "expenstream-recovery-codes-pending";

interface Session {
  id: string;
  deviceName: string;
  platform: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

type Msg = { tone: "ok" | "err"; text: string } | null;

async function errorOf(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

function ago(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 2) return "Active now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 31 ? `${d} day${d === 1 ? "" : "s"} ago` : new Date(iso).toLocaleDateString();
}

/**
 * Who can get in: the password, the second step, and the devices signed in
 * right now. Each opens in a sheet; the devices are listed on the page,
 * because a lost or sold phone is the moment most people come here.
 */
export function SecurityScreen() {
  const [sheet, setSheet] = useState<"password" | "two" | null>(null);
  const [two, setTwo] = useState<boolean | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch("/api/auth/2fa?status=1")
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d: { enabled?: boolean }) => !cancelled && setTwo(!!d.enabled))
      .catch(() => !cancelled && setTwo(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SubScreen title="Sign in & security">
      <Stat label="Two-step sign-in" value={two === null ? "…" : two ? "On" : "Off"} caption={two ? "A code is asked for at sign-in" : "Only your password is asked for"} />
      <Group label="Signing in">
        <ActionRow label="Password" sub="Change it, or set one if you use Google" onClick={() => setSheet("password")} />
        <ActionRow
          label="Two-step sign in"
          sub="A code from an authenticator app"
          value={two === null ? undefined : <Pill on={two}>{two ? "ON" : "OFF"}</Pill>}
          onClick={() => setSheet("two")}
        />
      </Group>
      {said && <Said tone="ok">{said}</Said>}

      <Sessions />

      <Sheet open={sheet === "password"} onClose={() => setSheet(null)} title="Password">
        <Password
          onDone={() => {
            setSheet(null);
            setSaid("Password changed.");
          }}
        />
      </Sheet>

      <Sheet open={sheet === "two"} onClose={() => setSheet(null)} title="Two-step sign in">
        {two !== null && (
          <TwoStep
            on={two}
            onChange={(on, text) => {
              setTwo(on);
              if (text) setSaid(text);
            }}
            onClose={() => setSheet(null)}
          />
        )}
      </Sheet>
    </SubScreen>
  );
}

function Password({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async () => {
    if (next.length < 8 || next.length > 72) return setError("A password is 8 to 72 characters.");
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/auth/change-password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current || undefined, newPassword: next }),
      });
      if (!res.ok) throw new Error(await errorOf(res, "The password did not change."));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The password did not change.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Field label="Current password" value={current} onChange={setCurrent} type="password" autoComplete="current-password" autoFocus />
      <Note>Leave empty if you have only signed in with Google.</Note>
      <Field label="New password" value={next} onChange={setNext} type="password" autoComplete="new-password" onEnter={() => void change()} />
      <Strength value={next} />
      {error && <Said tone="err">{error}</Said>}
      <SheetActions>
        <Btn kind="ink" disabled={busy || next.length < 8} onClick={() => void change()} style={{ flex: 1 }}>
          {busy ? "Changing…" : "Change password"}
        </Btn>
      </SheetActions>
    </>
  );
}

/** Four segments that fill as the password gets longer and more varied. Not a lecture. */
function Strength({ value }: { value: string }) {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(value)).length;
  const score = value.length < 8 ? (value ? 1 : 0) : Math.min(4, 1 + (value.length >= 12 ? 1 : 0) + (kinds >= 3 ? 1 : 0) + (kinds === 4 || value.length >= 16 ? 1 : 0));
  const word = ["8 characters or more", "Too short", "Fair", "Good", "Strong"][score];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }} aria-live="polite">
      <div style={{ display: "flex", gap: 4, flex: 1 }}>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= score ? (score < 2 ? "var(--over)" : "var(--ink)") : "var(--rule-2)", transition: "background .25s" }} />
        ))}
      </div>
      <span style={{ fontSize: 11.5, color: "var(--ink-3)", minWidth: 64, textAlign: "right" }}>{word}</span>
    </div>
  );
}

type Two = { step: "idle" } | { step: "scan"; qr: string | null; secret: string } | { step: "codes"; codes: string[] } | { step: "turning-off" };

function TwoStep({ on, onChange, onClose }: { on: boolean; onChange: (on: boolean, said?: string) => void; onClose: () => void }) {
  const [state, setState] = useState<Two>({ step: "idle" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const begin = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await authFetch("/api/auth/2fa");
      if (!res.ok) throw new Error(await errorOf(res, "Could not start. Try again."));
      const data = (await res.json()) as { enabled: boolean; uri?: string; secret?: string };
      if (data.enabled || !data.uri || !data.secret) return onChange(true);
      // Library defaults: black on white, what scanners expect in either theme.
      const qr = await QRCode.toDataURL(data.uri, { width: 200, margin: 2 }).catch(() => null);
      setState({ step: "scan", qr, secret: data.secret });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/auth/2fa/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (!res.ok) throw new Error("That code did not match. Use the newest one.");
      const data = (await res.json()) as { recoveryCodes?: string[] };
      setCode("");
      onChange(true);
      if (data.recoveryCodes?.length) {
        // Read by the reminder banner, so leaving before saving them still gets a nudge.
        localStorage.setItem(PENDING_CODES, "true");
        setState({ step: "codes", codes: data.recoveryCodes });
      } else {
        onChange(true, "Two-step sign in is on.");
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not match.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/auth/2fa", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (!res.ok) throw new Error(await errorOf(res, "That code did not match."));
      setCode("");
      onChange(false, "Two-step sign in is off.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not match.");
    } finally {
      setBusy(false);
    }
  };

  const codeField = (onEnter: () => void) => (
    <Field
      label="6-digit code"
      value={code}
      onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      mono
      autoFocus
      onEnter={() => code.length === 6 && onEnter()}
    />
  );

  if (state.step === "scan") {
    return (
      <>
        <Note>Scan with Google Authenticator, 1Password or Authy.</Note>
        {state.qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={state.qr} alt="QR code for an authenticator app" width={176} height={176} style={{ display: "block", margin: "12px auto 4px", borderRadius: 8 }} />
        )}
        <p className="es-mono" style={{ fontSize: 12.5, letterSpacing: "1px", textAlign: "center", color: "var(--ink-3)", margin: "4px 0 0", wordBreak: "break-all" }}>
          {state.secret.replace(/(.{4})/g, "$1 ").trim()}
        </p>
        {codeField(() => void confirm())}
        {error && <Said tone="err">{error}</Said>}
        <SheetActions>
          <Btn kind="ink" disabled={busy || code.length !== 6} onClick={() => void confirm()} style={{ flex: 1 }}>
            Turn on
          </Btn>
        </SheetActions>
      </>
    );
  }

  if (state.step === "codes") {
    return (
      <>
        <p style={{ fontSize: 14.5, fontWeight: 600, margin: "12px 0 0" }}>Save these recovery codes</p>
        <Note>Each signs you in once if you lose your phone. They will not be shown again.</Note>
        <div className="es-mono" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px", fontSize: 14, margin: "14px 0 0", padding: 14, borderRadius: 10, background: "var(--rule-2)" }}>
          {state.codes.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        {error && <Said tone="ok">{error}</Said>}
        <SheetActions>
          <Btn
            onClick={() => {
              void navigator.clipboard?.writeText(state.codes.join("\n"));
              setError("Copied.");
            }}
          >
            Copy
          </Btn>
          <Btn
            kind="ink"
            style={{ flex: 1 }}
            onClick={() => {
              localStorage.removeItem(PENDING_CODES);
              onChange(true, "Two-step sign in is on.");
              onClose();
            }}
          >
            I have saved them
          </Btn>
        </SheetActions>
      </>
    );
  }

  if (state.step === "turning-off") {
    return (
      <>
        <Note>Enter a current code from your authenticator to turn it off.</Note>
        {codeField(() => void turnOff())}
        {error && <Said tone="err">{error}</Said>}
        <SheetActions>
          <Btn kind="danger" disabled={busy || code.length !== 6} onClick={() => void turnOff()} style={{ flex: 1 }}>
            Turn off
          </Btn>
        </SheetActions>
      </>
    );
  }

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0 0" }}>
        <Pill on={on}>{on ? "ON" : "OFF"}</Pill>
        <span style={{ fontSize: 14 }}>{on ? "Signing in asks for a code." : "A password alone signs you in."}</span>
      </div>
      <Note>With it on, a leaked password is not enough on its own.</Note>
      {error && <Said tone="err">{error}</Said>}
      <SheetActions>
        {on ? (
          <Btn kind="danger" onClick={() => setState({ step: "turning-off" })} style={{ flex: 1 }}>
            Turn off
          </Btn>
        ) : (
          <Btn kind="ink" disabled={busy} onClick={() => void begin()} style={{ flex: 1 }}>
            {busy ? "Starting…" : "Set it up"}
          </Btn>
        )}
      </SheetActions>
    </>
  );
}

function DeviceGlyph({ platform }: { platform: string }) {
  const phone = /android|ios|iphone/i.test(platform);
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ink-2)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      {phone ? (
        <>
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M11 18.5h2" />
        </>
      ) : (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16.5V20" />
        </>
      )}
    </svg>
  );
}

function Sessions() {
  const [list, setList] = useState<Session[] | null>(null);
  const [armed, setArmed] = useState(false);
  const [said, setSaid] = useState<Msg>(null);

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/sessions");
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { sessions?: Session[] };
      setList(data.sessions ?? []);
    } catch {
      setList([]);
      setSaid({ tone: "err", text: "Could not load your devices." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const others = (list ?? []).filter((s) => !s.isCurrent);

  const signOut = async (id?: string) => {
    setSaid(null);
    const res = await authFetch(id ? `/api/sessions/${id}` : "/api/sessions", { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setSaid({ tone: "err", text: "That did not go through. Try again." });
    setArmed(false);
    setSaid({ tone: "ok", text: id ? "Signed out there." : "Signed out everywhere else." });
    void load();
  };

  return (
    <>
      <Group label="Signed in on" aside={list ? String(list.length) : undefined}>
        {list === null && <div className="es-srow" style={{ color: "var(--ink-4)", fontSize: 13 }}>Checking…</div>}
        {list?.map((s) => (
          <div key={s.id} className="es-srow" style={{ gap: 12, padding: "10px 0" }}>
            <DeviceGlyph platform={`${s.platform} ${s.deviceName}`} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14.5 }}>{s.deviceName}</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 1 }}>{s.isCurrent ? "This device" : ago(s.lastActiveAt)}</span>
            </span>
            {s.isCurrent ? (
              <Pill on>YOU</Pill>
            ) : (
              <Btn small onClick={() => void signOut(s.id)}>
                Sign out
              </Btn>
            )}
          </div>
        ))}
        {others.length > 1 && (
          <ActionRow tone="danger" arrow={false} label={armed ? `Tap again — signs out ${others.length} devices` : "Sign out everywhere else"} onClick={() => (armed ? void signOut() : setArmed(true))} />
        )}
      </Group>
      {said && <Said tone={said.tone}>{said.text}</Said>}
    </>
  );
}
