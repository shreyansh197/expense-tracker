import type { CSSProperties, ReactNode } from "react";

type StampKind = "box" | "bare" | "double" | "round";

interface StampProps {
  children: ReactNode;
  /** A smaller line above the word, for the ones that carry a date. */
  lead?: ReactNode;
  kind?: StampKind;
  /** Degrees. Nothing stamped by hand lands square. */
  tilt?: number;
  /** Seconds. It lands a beat after the page has settled, never with it. */
  delay?: number;
  size?: number;
  style?: CSSProperties;
}

const KIND: Record<StampKind, string> = {
  box: "es-stamp-box",
  bare: "es-stamp-bare",
  double: "es-stamp-double",
  round: "es-stamp-round",
};

/**
 * One of the cast.
 *
 * The app has no mascot and should not get one: a drawn creature would be
 * the only thing in it that is not printed, and the subject here is money
 * already spent — there is no good version of a smiling face telling
 * someone about their overspending. A stamp has a voice, an attitude and
 * an imperfect edge, and no face at all.
 *
 * Every one of these is earned. None is decoration, and the pair that
 * matters most — UNDER and OVER — are the same shape in the same ink in
 * the same place, so the receipt states what the month did without
 * changing its face about it.
 */
export function Stamp({
  children,
  lead,
  kind = "box",
  tilt = -7,
  delay = 0.5,
  size = 15,
  style,
}: StampProps) {
  return (
    <span
      className={`es-stamp ${KIND[kind]}`}
      style={
        {
          "--es-tilt": `${tilt}deg`,
          animationDelay: `${delay}s`,
          ...style,
        } as CSSProperties
      }
    >
      {lead !== undefined && (
        <span style={{ display: "block", fontSize: 7.5, letterSpacing: "1.1px" }}>{lead}</span>
      )}
      <span
        style={{
          display: "block",
          fontFamily: "var(--font-archivo)",
          fontWeight: 600,
          letterSpacing: lead === undefined ? "2.4px" : 0,
          fontSize: size,
          marginTop: lead === undefined ? 0 : 1,
        }}
      >
        {children}
      </span>
    </span>
  );
}
