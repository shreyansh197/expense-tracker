/**
 * Hand-drawn ink accents: an underline, a loose circle or a checkmark drawn
 * beside elements marked data-gl="ink" data-ink="underline|circle|check".
 *
 * inkPath() is pure and seeded: the same element gets the same stroke on
 * every visit and every resize. The DOM half measures the text's own line
 * boxes (Range.getClientRects), so an underline sits under the phrase's last
 * line wherever it wraps. It puts one aria-hidden SVG in the phrase's block
 * parent. Every stroke has pathLength="1", so fx.ts draws it with
 * strokeDashoffset 1 → 0, whatever its real length. Without script there is
 * no ink at all, and the page is exactly the design.
 */

export type InkKind = "underline" | "circle" | "check";

/** mulberry32: a tiny seeded PRNG, so strokes are stable. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A string's seed (FNV-1a), e.g. from the phrase it marks. */
export function seedOf(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** Smooth a list of points with quadratic curves through their midpoints. */
function smoothPath(pts: [number, number][]) {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += ` Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${f(last[0])} ${f(last[1])}`;
}

/**
 * The stroke for a w x h box (px), as an SVG path. Pure and deterministic
 * for a seed. The underline runs a little past both ends, the circle
 * overshoots its start like a pen that did not stop, and the check is
 * short-then-long.
 */
export function inkPath(kind: InkKind, w: number, h: number, seed = 1): string {
  const r = rng(seed);
  const j = (amp: number) => (r() - 0.5) * 2 * amp;
  const W = Math.max(4, w);
  const H = Math.max(4, h);
  if (kind === "underline") {
    const n = Math.max(4, Math.round(W / 40));
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // a slight rise to the right, as a hand drags the pen
      pts.push([t * W, H * 0.55 - t * H * 0.25 + j(H * 0.12)]);
    }
    return smoothPath(pts);
  }
  if (kind === "circle") {
    const cx = W / 2;
    const cy = H / 2;
    const n = 30;
    const start = -Math.PI * 0.62 + j(0.2);
    const sweep = Math.PI * 2 * 1.08;
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const a = start + (sweep * i) / n;
      const wob = 1 + j(0.035) + (i / n) * 0.05; // spirals out a touch at the end
      pts.push([cx + Math.cos(a) * (W / 2) * wob, cy + Math.sin(a) * (H / 2) * wob]);
    }
    return smoothPath(pts);
  }
  // check
  return `M${f(W * 0.08)} ${f(H * (0.52 + j(0.04)))} Q${f(W * 0.24)} ${f(H * 0.66)} ${f(W * 0.38)} ${f(H * 0.92)} Q${f(W * 0.58)} ${f(H * 0.42)} ${f(W * (0.94 + j(0.03)))} ${f(H * 0.06)}`;
}

/** Where a stroke goes, relative to its host, in px. */
export type InkBox = { left: number; top: number; width: number; height: number };

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** The ink box for the marked text's line boxes (`lines`, viewport px) inside `host` (viewport px). Pure. */
export function inkBox(kind: InkKind, lines: Rect[], host: Rect): InkBox | null {
  const ls = lines.filter((l) => l.width > 0 && l.height > 0);
  if (ls.length === 0) return null;
  const last = ls[ls.length - 1];
  if (kind === "underline") {
    const height = Math.max(10, last.height * 0.24);
    return { left: last.left - host.left - 3, top: last.bottom - host.top - height * 0.55, width: last.width + 6, height };
  }
  if (kind === "circle") {
    const top = Math.min(...ls.map((l) => l.top));
    const bottom = Math.max(...ls.map((l) => l.bottom));
    const left = Math.min(...ls.map((l) => l.left));
    const right = Math.max(...ls.map((l) => l.right));
    const padX = Math.max(6, (right - left) * 0.07);
    const padY = Math.max(4, (bottom - top) * 0.1);
    return { left: left - host.left - padX, top: top - host.top - padY, width: right - left + padX * 2, height: bottom - top + padY * 2 };
  }
  const s = Math.max(12, Math.min(22, last.height * 0.95));
  return { left: last.right - host.left + 5, top: last.top - host.top + (last.height - s) / 2, width: s, height: s };
}

const SVG = "http://www.w3.org/2000/svg";

export type InkMount = {
  target: HTMLElement;
  kind: InkKind;
  seed: number;
  host: HTMLElement;
  svg: SVGSVGElement;
  path: SVGPathElement;
};

/** Add the (empty) stroke for one marked element. Call layoutInk() to place it. */
export function mountInk(target: HTMLElement): InkMount | null {
  const kind = target.dataset.ink as InkKind;
  if (kind !== "underline" && kind !== "circle" && kind !== "check") return null;
  const doc = target.ownerDocument;
  const win = doc.defaultView!;
  const host = win.getComputedStyle(target).display.startsWith("inline") ? (target.parentElement ?? target) : target;
  host.classList.add("es-site-ink-host");
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("class", `es-site-ink es-site-ink-${kind}`);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = doc.createElementNS(SVG, "path");
  path.setAttribute("pathLength", "1");
  svg.appendChild(path);
  host.appendChild(svg);
  return { target, kind, seed: seedOf(target.textContent ?? kind), host, svg, path };
}

/** Read every mount's geometry first, then write: no layout thrash. */
export function layoutInk(mounts: InkMount[]) {
  const boxes = mounts.map((m) => {
    const range = m.target.ownerDocument.createRange();
    range.selectNodeContents(m.target);
    // The stroke may live inside the marked element (a block target): measure the words only.
    if (m.target.contains(m.svg)) range.setEndBefore(m.svg);
    const lines = Array.from(range.getClientRects());
    return inkBox(m.kind, lines, m.host.getBoundingClientRect());
  });
  mounts.forEach((m, i) => {
    const b = boxes[i];
    if (!b) {
      m.svg.style.display = "none";
      return;
    }
    m.svg.style.display = "";
    m.svg.style.left = `${b.left}px`;
    m.svg.style.top = `${b.top}px`;
    m.svg.setAttribute("width", String(Math.ceil(b.width)));
    m.svg.setAttribute("height", String(Math.ceil(b.height)));
    m.svg.setAttribute("viewBox", `0 0 ${Math.ceil(b.width)} ${Math.ceil(b.height)}`);
    m.path.setAttribute("d", inkPath(m.kind, b.width, b.height, m.seed));
  });
}

export function unmountInk(m: InkMount) {
  m.svg.remove();
  if (!m.host.querySelector(".es-site-ink")) m.host.classList.remove("es-site-ink-host");
}
