import type { CSSProperties } from "react";
import "./folds.css";

export type FoldKind = "crane" | "plane" | "crumple" | "balloon";

const LABEL: Record<FoldKind, string> = {
  crane: "A folded paper crane",
  plane: "A folded paper plane",
  crumple: "A crumpled ball of paper",
  balloon: "A folded paper balloon with streamers",
};

const MOTION: Record<FoldKind, string> = {
  crane: "es-fold-float",
  plane: "es-fold-glide",
  crumple: "es-fold-drop",
  balloon: "es-fold-puff",
};

const S = { strokeWidth: 2.1, strokeLinejoin: "round" as const };

function Crane() {
  return (
    <svg viewBox="0 0 96 76" width="100%" height="100%" aria-hidden="true">
      <path d="M44 34 L8 56 L21 35 Z" fill="var(--fold-ok-b)" stroke="var(--ok)" {...S} />
      <path d="M45 34 L15 9 L41 49 Z" fill="var(--fold-ok-a)" stroke="var(--ok)" {...S} />
      <path d="M44 33 L63 36 L53 68 L37 50 Z" fill="var(--fold-ok-b)" stroke="var(--ok)" {...S} />
      <path d="M47 34 L83 11 L59 51 Z" fill="var(--fold-ok-a)" stroke="var(--ok)" {...S} />
      <path d="M51 33 L77 7 L83 13 L57 38 Z" fill="var(--fold-ok-a)" stroke="var(--ok)" {...S} />
      <path d="M77 7 L93 4 L83 16 Z" fill="var(--ok)" />
    </svg>
  );
}

function Plane() {
  return (
    <svg viewBox="0 0 96 76" width="100%" height="100%" aria-hidden="true">
      <path d="M5 22 L91 6 L47 64 Z" fill="var(--fold-warm-a)" stroke="var(--over)" {...S} />
      <path d="M91 6 L47 64 L41 37 Z" fill="var(--fold-warm-b)" stroke="var(--over)" {...S} />
      <path d="M5 22 L41 37 L91 6" fill="none" stroke="var(--over)" {...S} />
    </svg>
  );
}

function Crumple() {
  return (
    <svg viewBox="0 0 96 76" width="100%" height="100%" aria-hidden="true">
      <path d="M19 32 L33 11 L58 7 L79 19 L86 43 L71 64 L44 70 L23 57 Z" fill="var(--fold-plain)" stroke="var(--edge)" {...S} />
      <path
        d="M33 11 L47 35 L19 32 M47 35 L79 19 M47 35 L86 43 M47 35 L71 64 M47 35 L44 70 M47 35 L23 57"
        fill="none"
        stroke="var(--fold-crease)"
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Balloon() {
  return (
    <svg viewBox="10 24 84 84" width="100%" height="100%" aria-hidden="true">
      <path d="M40 88 q-7 10 2 17" fill="none" stroke="var(--over)" strokeWidth={2.2} strokeLinecap="round" />
      <path d="M64 88 q8 9 0 17" fill="none" stroke="var(--ok)" strokeWidth={2.2} strokeLinecap="round" />
      <path d="M34 32 L52 32 L52 88 L36 88 L16 56 Z" fill="var(--fold-warm-a)" stroke="var(--edge)" {...S} />
      <path d="M52 32 L70 32 L88 56 L68 88 L52 88 Z" fill="var(--fold-ok-a)" stroke="var(--edge)" {...S} />
      <path d="M34 32 L52 50 L16 56 Z" fill="var(--fold-warm-b)" stroke="var(--edge)" {...S} />
      <path d="M70 32 L52 50 L88 56 Z" fill="var(--fold-ok-b)" stroke="var(--edge)" {...S} />
      <path d="M52 50 L36 88 M52 50 L68 88" fill="none" stroke="var(--fold-crease)" strokeWidth={1.6} />
      <ellipse cx="52" cy="32" rx="6.5" ry="2.3" fill="var(--edge)" />
    </svg>
  );
}

const ART: Record<FoldKind, () => React.JSX.Element> = { crane: Crane, plane: Plane, crumple: Crumple, balloon: Balloon };

const SCRAPS: { path: string; ink: string; at: number }[] = [
  { path: "es-scrap-a", ink: "var(--ok)", at: 0 },
  { path: "es-scrap-b", ink: "var(--over)", at: 0.25 },
  { path: "es-scrap-c", ink: "var(--edge)", at: 0.5 },
  { path: "es-scrap-a", ink: "var(--over)", at: 0.8 },
  { path: "es-scrap-c", ink: "var(--ok)", at: 1.05 },
];

/**
 * One of the four folds, at `size` px wide.
 *
 * `popper` throws paper scraps past it three times — only the crane and the
 * balloon earn that. `delay` holds the balloon flat until its moment (the
 * year card's last sheet tearing off). `still` draws it without moving,
 * for a share image or a list where several would dance at once.
 */
export function Fold({
  kind,
  size = 96,
  popper = false,
  delay = 0,
  still = false,
  label,
  style,
}: {
  kind: FoldKind;
  size?: number;
  popper?: boolean;
  delay?: number;
  still?: boolean;
  label?: string;
  style?: CSSProperties;
}) {
  const Art = ART[kind];
  const h = kind === "balloon" ? size : (size * 76) / 96;
  return (
    <span role="img" aria-label={label ?? LABEL[kind]} className="es-fold" style={{ width: size, height: h, ...style }}>
      <span
        className={still ? undefined : MOTION[kind]}
        style={{ display: "block", width: "100%", height: "100%", ["--fold-delay" as string]: `${delay}s` } as CSSProperties}
      >
        <Art />
      </span>
      {popper &&
        !still &&
        SCRAPS.map((s, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="es-scrap"
            style={
              {
                background: s.ink,
                ["--scrap-path" as string]: s.path,
                ["--scrap-delay" as string]: `${delay + (kind === "balloon" ? 0.9 : 0.2) + s.at}s`,
              } as CSSProperties
            }
          />
        ))}
    </span>
  );
}
