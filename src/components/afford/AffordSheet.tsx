"use client";

import { useMemo, useState } from "react";
import { Btn, Field, Said, Sheet } from "@/components/you/parts";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useWishlist } from "@/hooks/useWishlist";
import { savedOf } from "@/lib/wishSavings";
import { findOnWishlist, judgeWish } from "@/lib/wishlist";
import { VerdictTicket } from "./VerdictTicket";

export interface AskDraft {
  amount: number;
  category: string;
  /** What it is, if the person typed it on the form. */
  remark: string;
  /** The category's name, for a title when there is no remark. */
  label: string;
}

/**
 * "Should I?" — the log form's second exit.
 *
 * The same keypad, the same amount; instead of logging it, the month is
 * asked. The answer is a ticket (see VerdictTicket) and three ways on:
 * log it after all, put it on the wishlist to wait a week and save for,
 * or close.
 */
export function AffordSheet({
  draft,
  onClose,
  onLog,
  money,
}: {
  draft: AskDraft | null;
  onClose: () => void;
  onLog: (d: AskDraft) => void;
  money: (n: number) => string;
}) {
  const { ctx } = useMonthContext();
  const wishlist = useWishlist();
  const [kept, setKept] = useState<string | null>(null);
  /** Keeping something with no note: it needs a name first, or the list fills with "Shopping". */
  const [naming, setNaming] = useState(false);
  const [wishName, setWishName] = useState("");

  const verdict = useMemo(() => {
    if (!draft || !ctx) return null;
    return judgeWish({ id: "ask", name: draft.remark || draft.label, amount: draft.amount, addedAt: 0 }, ctx);
  }, [draft, ctx]);

  const name = draft ? (draft.remark.trim() || wishName.trim() || draft.label).toUpperCase() : "";
  const close = () => {
    setKept(null);
    setNaming(false);
    setWishName("");
    onClose();
  };

  // Already on the wishlist? Only when the note names it.
  const already = draft && !kept ? findOnWishlist(wishlist.items, draft.remark) : null;

  const keep = (what: string) => {
    if (!draft || !verdict) return;
    const r = wishlist.add(what, draft.amount, draft.category);
    if (typeof r === "string") return setKept(r);
    setNaming(false);
    setKept(`${r.name} is on your wishlist. Give it a week — if you still want it then, start putting money toward it.`);
  };
  const keepLabel = "Put it on my wishlist";

  return (
    <Sheet open={!!draft} onClose={close} title="Should I?">
      {!ctx && draft && <Said tone="err">There is no budget for this month yet, so there is nothing to weigh it against.</Said>}
      {draft && verdict && ctx && (
        <>
          <p className="es-mono" style={{ margin: "2px 0 12px", fontSize: 11, color: "var(--ink-3)" }}>
            {new Date().toLocaleString("en", { month: "long" }).toUpperCase()} · {ctx.today ? `${money(Math.max(0, ctx.today.left))} LEFT TODAY` : `${money(Math.max(0, Math.floor(ctx.spine.freePerDay)))} A DAY NOW`}
          </p>
          <VerdictTicket
            title={`${name} · ${money(draft.amount)}`}
            fold={verdict.fold}
            answer={verdict.answer}
            remainingDays={ctx.forecast.remainingDays}
            money={money}
          >
            {kept ? (
              <Btn kind="ink" onClick={close} style={{ flex: 1 }}>
                Done
              </Btn>
            ) : verdict.fold === "go" ? (
              <>
                <Btn kind="ink" onClick={() => onLog(draft)} style={{ flex: 1 }}>
                  Log it
                </Btn>
                <Btn onClick={close}>Close</Btn>
              </>
            ) : already ? (
              // It is already there: say so, don't add it twice.
              <>
                <Btn kind="ink" onClick={close} style={{ flex: 1 }}>
                  Leave it there
                </Btn>
                <Btn onClick={() => onLog(draft)} label="Log it anyway">
                  Anyway
                </Btn>
              </>
            ) : naming ? null : (
              <>
                <Btn
                  kind="ink"
                  style={{ flex: 1 }}
                  onClick={() => {
                    // A note names it; without one, ask — never "Shopping".
                    if (draft.remark.trim()) keep(draft.remark.trim());
                    else setNaming(true);
                  }}
                >
                  {keepLabel}
                </Btn>
                <Btn onClick={() => onLog(draft)} label="Log it anyway">
                  Anyway
                </Btn>
              </>
            )}
          </VerdictTicket>

          {!kept && already && verdict.fold !== "go" && (
            <div style={{ marginTop: 12 }}>
              <Said tone="ok">
                {`Already on your wishlist: ${already.name}. `}
                {savedOf(already) > 0 ? `${money(savedOf(already))} of ${money(already.amount)} put by.` : "Nothing put toward it yet."}
              </Said>
            </div>
          )}

          {naming && !kept && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
              <Field label="What is it?" value={wishName} onChange={setWishName} placeholder="Headphones" maxLength={80} autoFocus onEnter={() => wishName.trim() && keep(wishName.trim())} />
              <div style={{ display: "flex", gap: 8 }}>
                <Btn kind="ink" style={{ flex: 1 }} disabled={!wishName.trim()} onClick={() => keep(wishName.trim())}>
                  {keepLabel}
                </Btn>
                <Btn onClick={() => setNaming(false)}>Back</Btn>
              </div>
            </div>
          )}

          {kept && <Said tone={kept.includes("is on the wishlist") ? "ok" : "err"}>{kept}</Said>}
        </>
      )}
    </Sheet>
  );
}
