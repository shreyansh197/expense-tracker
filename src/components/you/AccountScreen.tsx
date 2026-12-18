"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { authFetch, clearAuthState, getAuthState, setAuthState } from "@/lib/authClient";
import { markLeavingForGood, wipeEverythingLocal } from "@/lib/localWipe";
import { SubScreen } from "./SubScreen";
import { ActionRow, Btn, Field, Group, Note, Row, Said, Sheet, SheetActions } from "./parts";
import { PhotoMount } from "./PhotoMount";

/** The longest edge a profile photo is stored at. Shown at 88px; 3x is plenty. */
const PHOTO_EDGE = 256;
const MAX_NAME = 120;

/**
 * Shrink a picked photo to a small JPEG before it leaves the phone.
 *
 * The old upload sent the file as it was, up to 5 MB, as a data URL — which
 * is then returned by /api/auth/check on every 30-second heartbeat and kept
 * in localStorage with the sign-in. A 256px JPEG is about 20 KB.
 */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That picture could not be opened. Try a JPEG or PNG."));
      el.src = url;
    });
    // Centre-cropped to a square: the frame is square.
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const edge = Math.min(PHOTO_EDGE, side);
    const canvas = document.createElement("canvas");
    canvas.width = edge;
    canvas.height = edge;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("That picture could not be opened.");
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, edge, edge);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * You, as the app knows you: a photo, a name, the address you sign in
 * with — and, at the very bottom and off the paper, the way to leave.
 */
export function AccountScreen() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [nameSaid, setNameSaid] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoSaid, setPhotoSaid] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [photoSheet, setPhotoSheet] = useState(false);
  const [nameSheet, setNameSheet] = useState(false);
  const [leaveSheet, setLeaveSheet] = useState(false);
  const [typed, setTyped] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  if (!user) {
    return (
      <SubScreen title="Account">
        <Note>You are not signed in.</Note>
      </SubScreen>
    );
  }

  const patch = async (body: { name?: string; avatarUrl?: string | null }) => {
    const res = await authFetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "That did not save. Try again.");
    }
    const data = (await res.json()) as { user: { name: string; avatarUrl: string | null } };
    const current = getAuthState().user;
    if (current) setAuthState({ user: { ...current, name: data.user.name, avatarUrl: data.user.avatarUrl } });
  };

  const pickPhoto = async (file: File) => {
    setPhotoSaid(null);
    if (!file.type.startsWith("image/")) return setPhotoSaid({ tone: "err", text: "That is not a picture." });
    setPhotoBusy(true);
    try {
      await patch({ avatarUrl: await shrink(file) });
      setPhotoSaid({ tone: "ok", text: "Photo changed." });
      setPhotoSheet(false);
    } catch (err) {
      setPhotoSaid({ tone: "err", text: err instanceof Error ? err.message : "That did not save." });
    } finally {
      setPhotoBusy(false);
    }
  };

  const saveName = async () => {
    const next = name.trim();
    if (!next) return setNameSaid({ tone: "err", text: "A name needs at least one letter." });
    if (next === user.name) return setNameSheet(false);
    try {
      await patch({ name: next.slice(0, MAX_NAME) });
      setNameSaid({ tone: "ok", text: "Name saved." });
      setNameSheet(false);
    } catch (err) {
      setNameSaid({ tone: "err", text: err instanceof Error ? err.message : "That did not save." });
    }
  };

  const leave = async () => {
    if (typed.trim().toLowerCase() !== "delete") return;
    setLeaving(true);
    setLeaveError(null);
    try {
      const res = await authFetch("/api/auth/delete-account", { method: "DELETE" });
      if (!res.ok) throw new Error("The account was not deleted. Nothing was removed.");
      markLeavingForGood(); // the app unmounts first, so nothing reads the database as it goes
      await new Promise((r) => setTimeout(r, 60));
      try {
        await wipeEverythingLocal();
        clearAuthState();
      } finally {
        window.location.replace("/");
      }
    } catch (err) {
      setLeaveError(err instanceof Error ? err.message : "The account was not deleted.");
      setLeaving(false);
    }
  };

  return (
    <SubScreen title="Account">
      <section style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "6px 0 4px" }}>
        <button
          type="button"
          onClick={() => {
            setPhotoSaid(null);
            setPhotoSheet(true);
          }}
          aria-label={user.avatarUrl ? "Change or remove photo" : "Add a photo"}
          className="es-press"
          style={{ position: "relative", border: "none", background: "none", padding: 0, cursor: "pointer" }}
        >
          <PhotoMount src={user.avatarUrl} size={96} />
          <span
            aria-hidden="true"
            style={{ position: "absolute", right: -8, bottom: -8, width: 30, height: 30, borderRadius: 15, background: "var(--ink)", color: "var(--paper)", display: "grid", placeItems: "center", boxShadow: "0 0 0 3px var(--paper)" }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </span>
        </button>
        <h2 className="es-display" style={{ fontSize: 24, margin: "16px 0 0", letterSpacing: "-0.4px", textAlign: "center" }}>
          {user.name}
        </h2>
        <p className="es-mono" style={{ fontSize: 12, color: "var(--ink-3)", margin: "4px 0 0", wordBreak: "break-all", textAlign: "center" }}>
          {user.email}
        </p>
      </section>

      <Group>
        <ActionRow
          label="Name"
          value={user.name}
          onClick={() => {
            setName(user.name);
            setNameSaid(null);
            setNameSheet(true);
          }}
        />
        <Row href="/settings/security" label="Sign in & security" sub="Password, two-step, devices" />
      </Group>

      {(nameSaid?.tone === "ok" || photoSaid?.tone === "ok") && <Said tone="ok">{nameSaid?.tone === "ok" ? nameSaid.text : photoSaid?.text}</Said>}

      <Group>
        <ActionRow
          tone="danger"
          label="Delete account"
          sub="Your account and every ledger it owns"
          onClick={() => {
            setTyped("");
            setLeaveError(null);
            setLeaveSheet(true);
          }}
        />
      </Group>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pickPhoto(f);
          e.target.value = "";
        }}
      />

      <Sheet open={photoSheet} onClose={() => !photoBusy && setPhotoSheet(false)} title="Photo">
        <div style={{ display: "flex", justifyContent: "center", margin: "18px 0 6px" }}>
          <PhotoMount src={user.avatarUrl} size={120} />
        </div>
        {photoSaid?.tone === "err" && <Said tone="err">{photoSaid.text}</Said>}
        <SheetActions>
          <Btn kind="ink" disabled={photoBusy} onClick={() => fileRef.current?.click()} style={{ flex: 1 }}>
            {photoBusy ? "Saving…" : user.avatarUrl ? "Choose another" : "Choose a photo"}
          </Btn>
          {user.avatarUrl && (
            <Btn
              disabled={photoBusy}
              onClick={async () => {
                setPhotoBusy(true);
                try {
                  await patch({ avatarUrl: null });
                  setPhotoSaid({ tone: "ok", text: "Photo removed." });
                  setPhotoSheet(false);
                } catch (err) {
                  setPhotoSaid({ tone: "err", text: err instanceof Error ? err.message : "That did not save." });
                } finally {
                  setPhotoBusy(false);
                }
              }}
            >
              Remove
            </Btn>
          )}
        </SheetActions>
      </Sheet>

      <Sheet open={nameSheet} onClose={() => setNameSheet(false)} title="Name">
        <Field label="What the app calls you" value={name} onChange={setName} maxLength={MAX_NAME} autoComplete="name" autoFocus onEnter={() => void saveName()} />
        {nameSaid?.tone === "err" && <Said tone="err">{nameSaid.text}</Said>}
        <SheetActions>
          <Btn kind="ink" disabled={!name.trim() || name.trim() === user.name} onClick={() => void saveName()} style={{ flex: 1 }}>
            Save
          </Btn>
          <Btn onClick={() => setNameSheet(false)}>Cancel</Btn>
        </SheetActions>
      </Sheet>

      <Sheet open={leaveSheet} onClose={() => !leaving && setLeaveSheet(false)} title="Delete your account?">
        <p style={{ fontSize: 14.5, lineHeight: 1.5, margin: "10px 0 0" }}>
          Your account, every ledger it owns and everything in them — from the server and this phone. No undo.
        </p>
        <Note>Take a copy from Your data first if you might want it.</Note>
        <Field label={'Type "delete" to confirm'} value={typed} onChange={setTyped} type="text" inputMode="text" autoComplete="off" autoFocus onEnter={() => void leave()} />
        {leaveError && <Said tone="err">{leaveError}</Said>}
        <SheetActions>
          <Btn kind="danger" disabled={typed.trim().toLowerCase() !== "delete" || leaving} onClick={() => void leave()} style={{ flex: 1 }}>
            {leaving ? "Deleting…" : "Delete my account"}
          </Btn>
          <Btn onClick={() => setLeaveSheet(false)} disabled={leaving}>
            Cancel
          </Btn>
        </SheetActions>
      </Sheet>
    </SubScreen>
  );
}
