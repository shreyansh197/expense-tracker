import type { ReactNode } from "react";
import { Art, type ArtName } from "./Art";
import "./paper.css";

/**
 * A page of its own, for moments that are not a screen of the app: an error,
 * a link from an email, the wait while sign-in finishes. Art, a kicker, a
 * headline, one plain line, and at most two ways on — the same paper and ink
 * as everything else, so arriving from an email does not feel like landing on
 * a different product.
 */
export function NoticePage({
  art,
  kicker,
  title,
  children,
  actions,
  busy,
}: {
  art: ArtName;
  kicker: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  /** A wait, not a message: announced politely, no heading jump. */
  busy?: boolean;
}) {
  return (
    <div className="es-home es-notice-page">
      <div className="es-notice-body" role={busy ? "status" : undefined} aria-live={busy ? "polite" : undefined}>
        <div style={{ display: "grid", placeItems: "center" }}>
          <Art name={art} />
        </div>
        <p className="es-notice-kicker">{kicker}</p>
        <h1 className="es-display es-notice-title">{title}</h1>
        {children && <div className="es-notice-text">{children}</div>}
        {actions && <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>{actions}</div>}
      </div>
    </div>
  );
}

/** A button-shaped link or button, in the two weights the app uses. */
export const noticeButton = (ink: boolean) =>
  ({
    minHeight: 48,
    padding: "0 20px",
    borderRadius: 14,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    font: "inherit",
    fontSize: 15,
    fontWeight: 650,
    textDecoration: "none",
    cursor: "pointer",
    background: ink ? "var(--ink)" : "transparent",
    color: ink ? "var(--paper)" : "var(--ink)",
    border: ink ? "1px solid var(--ink)" : "1px solid var(--edge)",
  }) as const;
