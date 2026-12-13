"use client";

import { useMemo, useState } from "react";
import { Btn, Said, Sheet } from "@/components/you/parts";
import { useMonthContext } from "@/hooks/useMonthContext";
import { useWishlist } from "@/hooks/useWishlist";
import { judgeWish, monthName } from "@/lib/wishlist";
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
  const [kept, setKept] = useState<string | null>(null);

  const verdict = useMemo(() => {
    if (!draft || !ctx) return null;
    return judgeWish({ id: "ask", name: draft.remark || draft.label, amount: draft.amount, addedAt: 0 }, ctx);
  }, [draft, ctx]);

  const name = draft ? (draft.remark.trim() || draft.label).toUpperCase() : "";
  const close = () => {
    setKept(null);
    onClose();
  };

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
            ) : (
              <>
                <Btn
                  kind="ink"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const r = wishlist.add(draft.remark.trim() || draft.label, draft.amount, draft.category);
                    if (typeof r === "string") return setKept(r);
                    const when = verdict.answer.affordableFrom;
                    setKept(when ? `On the wishlist. It should be comfortable from ${monthName(when)}.` : "On the wishlist. Its date moves as your months do.");
                  }}
                >
                  {verdict.answer.affordableFrom ? `Keep it for ${monthName(verdict.answer.affordableFrom)}` : "Keep it on the wishlist"}
                </Btn>
                <Btn onClick={() => onLog(draft)} label="Log it anyway">
                  Anyway
                </Btn>
              </>
            )}
          </VerdictTicket>
          {kept && <Said tone={kept.startsWith("On the") ? "ok" : "err"}>{kept}</Said>}
        </>
      )}
    </Sheet>
  );
}
