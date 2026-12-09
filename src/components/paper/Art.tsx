import "./paper.css";

/**
 * Small drawings for the moments between screens — offline, signing in, a
 * change that would not send, a link from an email. Ink on paper, a line
 * or two of motion each, the way a printed thing can move: a slip feeding
 * out, a stamp coming down, a plane that cannot leave.
 *
 * All motion is CSS (`.es-art-*` in paper.css), stops under reduced motion,
 * and the drawings are decorative: the words beside them carry the meaning.
 */

export type ArtName = "plane" | "printer" | "key" | "envelope" | "link" | "torn" | "unsent" | "sealed";

export function Art({ name, size = 96 }: { name: ArtName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 96 96",
    fill: "none",
    "aria-hidden": true,
    className: `es-art es-art-${name}`,
    style: { display: "block", overflow: "visible" as const },
  };
  const ink = "var(--ink)";
  const soft = "var(--ink-4)";
  const card = "var(--card)";
  const rule = "var(--edge)";

  switch (name) {
    // Offline: a paper plane on a loop that never quite leaves.
    case "plane":
      return (
        <svg {...common}>
          <path className="es-art-trail" d="M14 70c10-2 18-10 24-18 8-11 22-14 30-6 6 6 2 16-8 15" stroke={soft} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="1 7" />
          <g className="es-art-bob">
            <path d="M44 34l38-14-12 40-11-13-15-13z" fill={card} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M59 47l23-27" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M59 47l-3 12 3-12z" fill={ink} />
          </g>
        </svg>
      );

    // Working: a slip feeding out of a slot, a line printed at a time.
    case "printer":
      return (
        <svg {...common}>
          <rect x="14" y="22" width="68" height="20" rx="7" fill={card} stroke={ink} strokeWidth="2.2" />
          <path d="M24 34h48" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
          <g className="es-art-feed">
            <path d="M26 34h44v44l-5.5 5-5.5-5-5.5 5-5.5-5-5.5 5-5.5-5-5.5 5-5.5-5z" fill={card} stroke={rule} strokeWidth="1.6" strokeLinejoin="round" />
            <path className="es-art-line es-art-l1" d="M34 48h28" stroke={soft} strokeWidth="2.6" strokeLinecap="round" />
            <path className="es-art-line es-art-l2" d="M34 57h18" stroke={soft} strokeWidth="2.6" strokeLinecap="round" />
            <path className="es-art-line es-art-l3" d="M34 66h24" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
          </g>
        </svg>
      );

    // A new password: a key drawn in, then turned.
    case "key":
      return (
        <svg {...common}>
          <g className="es-art-turn">
            <circle className="es-art-draw" cx="34" cy="48" r="13" stroke={ink} strokeWidth="2.6" pathLength={1} />
            <path className="es-art-draw es-art-d2" d="M47 48h33M70 48v9M78 48v6" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
            <circle cx="34" cy="48" r="4" fill={ink} className="es-art-dot" />
          </g>
        </svg>
      );

    // An invitation: the flap lifts and a card rises out.
    case "envelope":
      return (
        <svg {...common}>
          <g className="es-art-rise">
            <rect x="26" y="26" width="44" height="40" rx="4" fill={card} stroke={rule} strokeWidth="1.6" />
            <path d="M34 38h28M34 46h18" stroke={soft} strokeWidth="2.6" strokeLinecap="round" />
          </g>
          <path d="M16 44h64v34a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4z" fill={card} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M16 46l32 20 32-20" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path className="es-art-flap" d="M16 44l32-20 32 20" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
      );

    // Linking a device: two slips, a stitch of dots running between them.
    case "link":
      return (
        <svg {...common}>
          <rect x="8" y="24" width="28" height="48" rx="6" fill={card} stroke={ink} strokeWidth="2.2" />
          <rect x="60" y="24" width="28" height="48" rx="6" fill={card} stroke={ink} strokeWidth="2.2" />
          <path d="M16 36h12M16 44h8M68 36h12M68 44h8" stroke={soft} strokeWidth="2.4" strokeLinecap="round" />
          <path className="es-art-stitch" d="M38 48h20" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 6" />
        </svg>
      );

    // Something broke: a receipt torn off short, with one line in red.
    case "torn":
      return (
        <svg {...common}>
          <g className="es-art-shudder">
            <path d="M18 8h60v66l-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6z" fill={card} stroke={rule} strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M30 26h36M30 38h24M30 50h30" stroke={soft} strokeWidth="3" strokeLinecap="round" />
            <path d="M30 62h14" stroke="var(--over)" strokeWidth="3" strokeLinecap="round" />
          </g>
        </svg>
      );

    // A change that would not send: the plane comes back to the slip.
    case "unsent":
      return (
        <svg {...common}>
          <path d="M20 16h46v60l-5.75 5-5.75-5-5.75 5-5.75-5-5.75 5-5.75-5-5.75 5z" fill={card} stroke={rule} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M30 32h26M30 42h16M30 52h20" stroke={soft} strokeWidth="2.6" strokeLinecap="round" />
          <g className="es-art-return">
            <path d="M62 44l24-9-8 25-7-8-9-8z" fill={card} stroke="var(--over)" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M71 52l15-17" stroke="var(--over)" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        </svg>
      );

    // Done: a slip, and a stamp that comes down on it.
    case "sealed":
      return (
        <svg {...common}>
          <path d="M20 10h56v66l-5.6 5-5.6-5-5.6 5-5.6-5-5.6 5-5.6-5-5.6 5-5.6-5-5.6 5z" fill={card} stroke={rule} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M30 26h36M30 36h22" stroke={soft} strokeWidth="2.6" strokeLinecap="round" />
          <g className="es-art-stamp">
            <circle cx="56" cy="58" r="17" stroke="var(--ok)" strokeWidth="2.6" />
            <path className="es-art-draw es-art-d2" d="M48 58.5l5.5 5.5 11-12" stroke="var(--ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
          </g>
        </svg>
      );
  }
}
