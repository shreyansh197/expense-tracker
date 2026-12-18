import "@/components/paper/paper.css";

/** Blank paper while the route loads, so the old grey skeleton never flashes up. */
export default function WorkLoading() {
  return <div className="es-home" aria-busy="true" style={{ minHeight: "100dvh", backgroundColor: "var(--paper)" }} />;
}
