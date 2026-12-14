"use client";

import { useMemo, useState } from "react";
import { Btn, Field, Said, Sheet } from "@/components/you/parts";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useWishlist } from "@/hooks/useWishlist";
import { useWishSavings } from "@/hooks/useWishSavings";
import { delayDays } from "@/lib/wishSavings";
import { findOnWishlist, judgeWish, monthName } from "@/lib/wishlist";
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
 * log it after all, keep it on the wishlist for the month it becomes
 * comfortable, or close.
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
  const savings = useWishSavings();
  const [kept, setKept] = useState<string | null>(null);
  /** Keeping something with no note: it needs a name first, or the list fills with "Shopping". */
  const [naming, setNaming] = useState(false);
  const [wishName, setWishName] = useState("");
  /** "Is it this one?" was answered no: treat it as something new. */
  const [notThat, setNotThat] = useState(false);

  const verdict = useMemo(() => {
    if (!draft || !ctx) return null;
    return judgeWish({ id: "ask", name: draft.remark || draft.label, amount: draft.amount, addedAt: 0 }, ctx);
  }, [draft, ctx]);

  const name = draft ? (draft.remark.trim() || wishName.trim() || draft.label).toUpperCase() : "";
  const close = () => {
    setKept(null);
    setNaming(false);
    setWishName("");
    setNotThat(false);
    onClose();
  };

  // Already on the wishlist? By the note's name, or — with no note — a guess
  // by price that she confirms.
  const onList = draft && !kept ? findOnWishlist(wishlist.items, draft.remark, draft.amount) : null;
  const already = onList && (onList.sure || !notThat) ? onList : null;

  const keep = (what: string) => {
    if (!draft || !verdict) return;
    const r = wishlist.add(what, draft.amount, draft.category);
    if (typeof r === "string") return setKept(r);
    setNaming(false);
    const when = verdict.answer.affordableFrom;
    setKept(when ? `${r.name} is on the wishlist. It should be comfortable from ${monthName(when)}.` : `${r.name} is on the wishlist. Its date moves as your months do.`);
  };
  const keepLabel = verdict?.answer.affordableFrom ? `Keep it for ${monthName(verdict.answer.affordableFrom)}` : "Keep it on the wishlist";

  return (
    <Sheet open={!!draft} onClose={close} title="Should I?">
      {!ctx && draft && <Said tone="err">There is no budget for this month yet, so there is nothing to weigh it against.</Said>}
      {draft && verdict && ctx && (
        <>
          <p className="es-mono" style={{ margin: "2px 0 12px", fontSize: 11, color: "var(--ink-3)" }}>
            {new Date().toLocaleString("en", { month: "long" }).toUpperCase()} · {money(Math.max(0, Math.floor(ctx.spine.freePerDay)))} A DAY NOW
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
                  {already.sure ? "Leave it there" : "Yes, that's it"}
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

          {(() => {
            // What this does to the wish at the top of the list, unless this is it.
            const top = savings?.progress.find((x) => !x.ready);
            if (!top || !savings || kept || (already && already.item.id === top.item.id)) return null;
            const days = delayDays(draft.amount, savings.pace);
            if (!days) return null;
            return (
              <p style={{ margin: "12px 0 0", fontSize: 14, lineHeight: 1.45, color: "var(--ink-2)" }}>
                Buying this puts <strong style={{ fontWeight: 650, color: "var(--ink)" }}>{top.item.name}</strong> back about{" "}
                {days < 60 ? `${days} ${days === 1 ? "day" : "days"}` : `${Math.round(days / 30)} months`}.
              </p>
            );
          })()}

          {!kept && already && verdict.fold !== "go" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
              <Said tone="ok">
                {already.sure
                  ? `Already on your wishlist: ${already.item.name}, ${money(already.item.amount)}.`
                  : `Is it the ${already.item.name} on your wishlist (${money(already.item.amount)})?`}
                {(() => {
                  const s = savings?.progress.find((x) => x.item.id === already.item.id);
                  return s && s.saved > 0 ? ` ${money(s.saved)} of it is saved.` : "";
                })()}
                {verdict.answer.affordableFrom
                    ? ` It's comfortable from ${monthName(verdict.answer.affordableFrom)}.`
                    : ""}
              </Said>
              {!already.sure && (
                <Btn onClick={() => setNotThat(true)} small>
                  No, something else
                </Btn>
              )}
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
