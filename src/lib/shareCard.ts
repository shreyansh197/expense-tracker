/**
 * The month and year cards as a picture, for sharing.
 *
 * Drawn on a canvas rather than screenshotted, so the image is the same on
 * every phone, carries no part of the app around it, and never contains
 * anything the card does not show: no budget, no categories, no balance.
 * 1080 × 1350 is the 4:5 a feed shows without cropping.
 *
 * Browser only. Every caller is a click handler.
 */

import type { DayMark } from "./yearReview";

export const CARD_W = 1080;
export const CARD_H = 1350;

const C = {
  desk: "#b9af9b",
  paper: "#eeeae1",
  card: "#f8f6f1",
  ink: "#16150f",
  ink2: "#3f3c34",
  ink3: "#5b574d",
  edge: "#857e70",
  rule: "#cfc8ba",
  dash: "#c3bba9",
  over: "#b93f17",
  ok: "#23744f",
  okA: "#e3f0e8",
  okB: "#c9e0d2",
  warmA: "#f6e3d8",
  warmB: "#edcdb9",
  plain: "#efe7da",
  crease: "#a89f8c",
  pale: "#e0d8c7",
};

export type FoldName = "crane" | "crumple" | "balloon";

export interface MonthCardImage {
  kind: "month";
  held: boolean;
  /** "DECEMBER IS CLOSED" */
  kicker: string;
  /** "DEC '26" */
  stamp: string;
  /** "December behaved." */
  headline: string;
  /** "₹7,400" */
  figure: string;
  /** "spare, and the third month running" */
  line: string;
  /** "28 days inside the day's share" */
  fact: string;
  days: DayMark[];
  since: number;
}

export interface YearCardImage {
  kind: "year";
  year: number;
  daysWritten: number;
  longestRun: number;
  monthsHeld: number;
  monthsCounted: number;
  /** "₹74,400" */
  leftOver: string;
  leftOverLabel: string;
  months: { short: string; over: boolean; counted: boolean }[];
}

export type CardImage = MonthCardImage | YearCardImage;

// ── fonts ────────────────────────────────────────────────────────

function family(variable: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
    || getComputedStyle(document.body).getPropertyValue(variable).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

async function fonts() {
  const display = family("--font-archivo", "system-ui, sans-serif");
  const sans = family("--font-geist", "system-ui, sans-serif");
  const mono = family("--font-geist-mono", "ui-monospace, monospace");
  try {
    await Promise.all([
      document.fonts.load(`800 120px ${display}`),
      document.fonts.load(`500 40px ${sans}`),
      document.fonts.load(`500 28px ${mono}`),
    ]);
  } catch {
    /* fall back to system faces */
  }
  return { display, sans, mono };
}

type Fonts = Awaited<ReturnType<typeof fonts>>;

// ── drawing helpers ──────────────────────────────────────────────

/** Mono labels are tracked out; canvas letterSpacing is not everywhere yet. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: "left" | "center" | "right" = "left") {
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, widths.length - 1);
  let at = align === "left" ? x : align === "center" ? x - total / 2 : x - total;
  const prev = ctx.textAlign;
  ctx.textAlign = "left";
  [...text].forEach((ch, i) => {
    ctx.fillText(ch, at, y);
    at += widths[i] + spacing;
  });
  ctx.textAlign = prev;
  return total;
}

/** A card with scalloped tear lines top and bottom. */
function tornCard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  const r = 12;
  ctx.save();
  ctx.fillStyle = "rgba(42,39,33,.16)";
  ctx.fillRect(x, y + 8, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y + r, w, h - 2 * r);
  for (let cx = x + r; cx <= x + w - r + 0.5; cx += 2 * r) {
    ctx.beginPath();
    ctx.arc(cx, y + r, r, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, y + h - r, r, 0, Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

function perforation(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, desk: string) {
  ctx.save();
  ctx.strokeStyle = C.dash;
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(x + 30, y);
  ctx.lineTo(x + w - 30, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = desk;
  for (const cx of [x, x + w]) {
    ctx.beginPath();
    ctx.arc(cx, y, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function stamp(ctx: CanvasRenderingContext2D, f: Fonts, text: string, x: number, y: number, ink: string, tilt: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.font = `500 34px ${f.mono}`;
  const w = [...text].reduce((s, ch) => s + ctx.measureText(ch).width, 0) + 3 * (text.length - 1) + 44;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -32, w, 64, 14);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textBaseline = "middle";
  spaced(ctx, text, 0, 2, 3, "center");
  ctx.restore();
}

const FOLD_PATHS: Record<FoldName, { d: string; fill: string; stroke: string | null; width?: number }[]> = {
  crane: [
    { d: "M44 34 L8 56 L21 35 Z", fill: C.okB, stroke: C.ok },
    { d: "M45 34 L15 9 L41 49 Z", fill: C.okA, stroke: C.ok },
    { d: "M44 33 L63 36 L53 68 L37 50 Z", fill: C.okB, stroke: C.ok },
    { d: "M47 34 L83 11 L59 51 Z", fill: C.okA, stroke: C.ok },
    { d: "M51 33 L77 7 L83 13 L57 38 Z", fill: C.okA, stroke: C.ok },
    { d: "M77 7 L93 4 L83 16 Z", fill: C.ok, stroke: null },
  ],
  crumple: [
    { d: "M19 32 L33 11 L58 7 L79 19 L86 43 L71 64 L44 70 L23 57 Z", fill: C.plain, stroke: C.edge },
    { d: "M33 11 L47 35 L19 32 M47 35 L79 19 M47 35 L86 43 M47 35 L71 64 M47 35 L44 70 M47 35 L23 57", fill: "", stroke: C.crease, width: 1.7 },
  ],
  balloon: [
    { d: "M40 88 q-7 10 2 17", fill: "", stroke: C.over, width: 2.2 },
    { d: "M64 88 q8 9 0 17", fill: "", stroke: C.ok, width: 2.2 },
    { d: "M34 32 L52 32 L52 88 L36 88 L16 56 Z", fill: C.warmA, stroke: C.edge },
    { d: "M52 32 L70 32 L88 56 L68 88 L52 88 Z", fill: C.okA, stroke: C.edge },
    { d: "M34 32 L52 50 L16 56 Z", fill: C.warmB, stroke: C.edge },
    { d: "M70 32 L52 50 L88 56 Z", fill: C.okB, stroke: C.edge },
    { d: "M52 50 L36 88 M52 50 L68 88", fill: "", stroke: C.crease, width: 1.6 },
  ],
};

function fold(ctx: CanvasRenderingContext2D, name: FoldName, cx: number, cy: number, width: number) {
  const vbW = name === "balloon" ? 104 : 96;
  const vbH = name === "balloon" ? 108 : 76;
  const s = width / vbW;
  ctx.save();
  ctx.translate(cx - (vbW * s) / 2, cy - (vbH * s) / 2);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const p of FOLD_PATHS[name]) {
    const path = new Path2D(p.d);
    if (p.fill) {
      ctx.fillStyle = p.fill;
      ctx.fill(path);
    }
    if (p.stroke) {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.width ?? 2.1;
      ctx.stroke(path);
    }
  }
  if (name === "balloon") {
    ctx.fillStyle = C.edge;
    ctx.beginPath();
    ctx.ellipse(52, 32, 6.5, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Thrown paper scraps, frozen mid-air, within an ellipse around the fold. */
function scraps(ctx: CanvasRenderingContext2D, cx: number, cy: number, sx: number, sy: number) {
  const bits: [number, number, number, string][] = [
    [-1.1, -0.6, 28, C.ok],
    [-0.55, -1.05, -40, C.over],
    [0.05, -1.25, 15, C.edge],
    [0.6, -0.95, 62, C.over],
    [1.15, -0.45, -22, C.ok],
    [-1.3, 0.25, 48, C.over],
    [1.3, 0.3, -55, C.edge],
  ];
  for (const [dx, dy, rot, ink] of bits) {
    ctx.save();
    ctx.translate(cx + dx * sx, cy + dy * sy);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.fillStyle = ink;
    ctx.fillRect(-9, -12, 18, 24);
    ctx.restore();
  }
}

// ── the two cards ────────────────────────────────────────────────

function drawMonth(ctx: CanvasRenderingContext2D, f: Fonts, d: MonthCardImage) {
  const x = 90;
  const w = CARD_W - 180;
  const y = 70;
  const h = CARD_H - 140;
  ctx.save();
  ctx.translate(CARD_W / 2, CARD_H / 2);
  ctx.rotate(((d.held ? -0.8 : 0.8) * Math.PI) / 180);
  ctx.translate(-CARD_W / 2, -CARD_H / 2);
  tornCard(ctx, x, y, w, h, C.card);

  ctx.fillStyle = C.ink3;
  ctx.font = `500 30px ${f.mono}`;
  ctx.textBaseline = "alphabetic";
  spaced(ctx, d.kicker, x + 64, y + 96, 3);
  stamp(ctx, f, d.stamp, x + w - 150, y + 150, d.held ? C.ok : C.edge, -9);

  const foldY = y + 330;
  if (d.held) scraps(ctx, x + w / 2, foldY + 10, 250, 120);
  fold(ctx, d.held ? "crane" : "crumple", x + w / 2, foldY, 330);

  ctx.fillStyle = C.ink;
  ctx.textAlign = "center";
  ctx.font = `600 60px ${f.sans}`;
  ctx.fillText(d.headline, x + w / 2, y + 580);
  ctx.font = `800 168px ${f.display}`;
  ctx.fillStyle = d.held ? C.ink : C.over;
  ctx.fillText(d.figure, x + w / 2, y + 760);
  ctx.fillStyle = C.ink2;
  ctx.font = `500 40px ${f.sans}`;
  ctx.fillText(d.line, x + w / 2, y + 830);
  ctx.textAlign = "left";

  perforation(ctx, x, y + 900, w, C.desk);

  // The month's days as dots: dark inside the share, accent over.
  const cols = 16;
  const gap = 46;
  const left = x + w / 2 - ((cols - 1) * gap) / 2;
  d.days.forEach((m, i) => {
    const cx = left + (i % cols) * gap;
    const cy = y + 975 + Math.floor(i / cols) * gap;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    if (m === "none") {
      ctx.strokeStyle = C.rule;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      ctx.fillStyle = m === "over" ? C.over : C.ink2;
      ctx.fill();
    }
  });
  ctx.fillStyle = C.ink2;
  ctx.font = `500 34px ${f.sans}`;
  ctx.textAlign = "center";
  ctx.fillText(d.fact, x + w / 2, y + 1100);
  ctx.textAlign = "left";
  ctx.fillStyle = C.ink3;
  ctx.font = `500 24px ${f.mono}`;
  spaced(ctx, `EXPENSTREAM · KEPT SINCE ${d.since}`, x + w / 2, y + h - 52, 3, "center");
  ctx.restore();
}

function drawYear(ctx: CanvasRenderingContext2D, f: Fonts, d: YearCardImage) {
  const x = 90;
  const w = CARD_W - 180;
  const y = 70;
  const h = CARD_H - 140;
  ctx.save();
  ctx.translate(CARD_W / 2, CARD_H / 2);
  ctx.rotate((1 * Math.PI) / 180);
  ctx.translate(-CARD_W / 2, -CARD_H / 2);
  tornCard(ctx, x, y, w, h, C.card);

  ctx.fillStyle = C.ink;
  ctx.font = `800 120px ${f.display}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(String(d.year), x + 64, y + 160);
  ctx.fillStyle = C.ink3;
  ctx.font = `500 28px ${f.mono}`;
  spaced(ctx, "A YEAR ON PAPER", x + w - 64, y + 150, 3, "right");

  // The binding board, with the last sheet already torn off.
  const bx = x + 50;
  const bw = w - 100;
  const by = y + 210;
  const bh = 520;
  ctx.fillStyle = "#e9e1d2";
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 22);
  ctx.fill();
  for (const rx of [bx + bw * 0.3, bx + bw * 0.7]) {
    ctx.fillStyle = "#cdc4b1";
    ctx.beginPath();
    ctx.roundRect(rx - 9, by - 18, 18, 48, 9);
    ctx.fill();
  }
  scraps(ctx, bx + bw / 2, by + 200, 270, 110);
  fold(ctx, "balloon", bx + bw / 2, by + 180, 290);
  ctx.fillStyle = C.ink;
  ctx.textAlign = "center";
  ctx.font = `800 140px ${f.display}`;
  ctx.fillText(String(d.daysWritten), bx + bw / 2, by + 430);
  ctx.fillStyle = C.ink3;
  ctx.font = `500 28px ${f.mono}`;
  spaced(ctx, "DAYS YOU WROTE IT DOWN", bx + bw / 2, by + 482, 3, "center");
  ctx.textAlign = "left";

  // Twelve stubs: one per month, coloured by how it went.
  const sw = (w - 100 - 11 * 10) / 12;
  d.months.forEach((m, i) => {
    const sx = x + 50 + i * (sw + 10);
    const sy = y + 780;
    ctx.fillStyle = !m.counted ? "#e9e1d2" : m.over ? C.over : C.ok;
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, 90, 8);
    ctx.fill();
    ctx.fillStyle = m.counted ? "#ffffff" : C.ink3;
    ctx.font = `500 22px ${f.mono}`;
    ctx.textAlign = "center";
    ctx.fillText(m.short, sx + sw / 2, sy + 56);
    ctx.textAlign = "left";
  });

  perforation(ctx, x, y + 930, w, C.desk);

  const stats: [string, string][] = [
    [String(d.longestRun), "LONGEST RUN"],
    [`${d.monthsHeld} of ${d.monthsCounted}`, "MONTHS UNDER"],
    [d.leftOver, d.leftOverLabel],
  ];
  const colW = (w - 128) / 3;
  stats.forEach(([v, k], i) => {
    const cx = x + 64 + i * colW;
    ctx.fillStyle = i === 2 && d.leftOverLabel === "LEFT OVER" ? C.ok : i === 2 ? C.over : C.ink;
    ctx.font = `800 62px ${f.display}`;
    ctx.fillText(v, cx, y + 1050, colW - 16);
    ctx.fillStyle = C.ink3;
    ctx.font = `500 22px ${f.mono}`;
    spaced(ctx, k, cx, y + 1094, 2);
  });
  ctx.fillStyle = C.ink3;
  ctx.font = `500 24px ${f.mono}`;
  spaced(ctx, "EXPENSTREAM", x + w / 2, y + h - 52, 3, "center");
  ctx.restore();
}

/** Draw a card onto a fresh canvas. */
export async function renderCard(card: CardImage): Promise<HTMLCanvasElement> {
  const f = await fonts();
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the card.");
  ctx.fillStyle = C.desk;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (card.kind === "month") drawMonth(ctx, f, card);
  else drawYear(ctx, f, card);
  return canvas;
}

export type ShareOutcome = "shared" | "saved" | "cancelled";

/**
 * Hand the card to the system share sheet; where there is none, save it.
 * The text goes with it only where the target takes text beside a file.
 */
export async function shareCard(card: CardImage, fileName: string, text: string): Promise<ShareOutcome> {
  const canvas = await renderCard(card);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (!blob) throw new Error("Could not make the picture.");
  const file = new File([blob], fileName, { type: "image/png" });
  try {
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text });
      return "shared";
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved";
}
