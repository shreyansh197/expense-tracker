"use client";

/**
 * A photograph held into a ledger by four paper corners — or, with no
 * photo, the blank paper the corners would hold one onto. Not a circle
 * with an initial in it.
 *
 * The You page used to draw only the blank version, so a photo the user
 * had set never appeared anywhere in the new screens.
 */
export function PhotoMount({ src, size = 60 }: { src?: string | null; size?: number }) {
  const corner = Math.round(size * 0.22);
  const corners = [
    { top: 0, left: 0, borderWidth: `${corner}px ${corner}px 0 0`, borderColor: "var(--rule) transparent transparent transparent" },
    { top: 0, right: 0, borderWidth: `0 ${corner}px ${corner}px 0`, borderColor: "transparent var(--rule) transparent transparent" },
    { bottom: 0, left: 0, borderWidth: `${corner}px 0 0 ${corner}px`, borderColor: "transparent transparent transparent var(--rule)" },
    { bottom: 0, right: 0, borderWidth: `0 0 ${corner}px ${corner}px`, borderColor: "transparent transparent var(--rule) transparent" },
  ];
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      {src ? (
        // A data URL or a Google photo; next/image would need a loader for
        // the one and a remote pattern for the other, at 60px.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ display: "block", width: size, height: size, objectFit: "cover", borderRadius: 3 }} />
      ) : (
        <div style={{ width: size, height: size, borderRadius: 3, background: "var(--rule-2)" }} />
      )}
      {corners.map((c, i) => (
        <span key={i} aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, borderStyle: "solid", ...c }} />
      ))}
    </div>
  );
}
