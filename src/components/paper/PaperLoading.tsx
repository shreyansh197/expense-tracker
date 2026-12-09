import { Art } from "./Art";
import "./paper.css";

/**
 * What a route shows while it loads: plain paper, and — only if the wait
 * runs past half a second — a slip printing in the middle of it. Most loads
 * finish before then, so most of the time you see nothing at all, which is
 * the point: no grey blocks flashing up and vanishing.
 */
export function PaperLoading({ label }: { label: string }) {
  return (
    <div
      className="es-home"
      role="status"
      aria-busy="true"
      aria-label={label}
      style={{ minHeight: "100dvh", background: "var(--paper)", display: "grid", placeItems: "center" }}
    >
      <div style={{ opacity: 0, animation: "es-fade-up .4s .5s ease-out forwards" }}>
        <Art name="printer" size={72} />
      </div>
    </div>
  );
}
