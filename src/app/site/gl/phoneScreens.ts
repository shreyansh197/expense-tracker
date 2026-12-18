import { formatINR } from "@/lib/landing";
import type { StoryFrame } from "./storyFrame";

/**
 * The 3D phone's screens, drawn on a 2D canvas that three.js uses as a
 * texture. Nothing here invents a figure. Every word and number is read from
 * the page's own HTML phones (the hero's, which follows the sliders, and the
 * story's in Story.tsx). The only moving parts are the story's, from
 * storyFrame(): the typed income, the rows arriving and the number settling.
 * Those come from src/lib/landing.ts.
 *
 * The screen is 276 x 596 CSS px, the same as the HTML phones' screens,
 * drawn at 2x. The top 44px is left clear for the camera pill.
 */

export const SCREEN = { w: 276, h: 596, scale: 2, top: 46 } as const;

const C = {
  paper: "#eeeae1",
  surface: "#f7f4ec",
  ink: "#16150f",
  ink2: "#3f3c34",
  ink3: "#5b574d",
  rule: "#cfc8ba",
  ruleStrong: "#8a8374",
  accent: "#b5654a",
  deep: "#8b4a34",
};

export type Fonts = { display: string; text: string; mono: string };

/** The page's own font stacks (next/font names included), for the canvas. */
export function readFonts(doc: Document): Fonts {
  const fam = (sel: string, fallback: string) => {
    const el = doc.querySelector(sel);
    return el ? doc.defaultView!.getComputedStyle(el).fontFamily || fallback : fallback;
  };
  return {
    display: fam(".es-site-d", "Archivo, system-ui, sans-serif"),
    text: fam(".es-site", "Geist, system-ui, sans-serif"),
    mono: fam(".es-site-m", "'Geist Mono', ui-monospace, monospace"),
  };
}

const txt = (root: ParentNode, sel: string) => (root.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();

/* ── the hero's screen ────────────────────────────────────────── */

export type HeroScreen = { kicker: string; amount: string; cap: string; rows: { left: string; right: string; quiet: boolean }[]; log: string };

/** Read the hero's HTML screen (HeroLive.tsx), which follows the sliders. */
export function readHeroScreen(screen: ParentNode): HeroScreen {
  return {
    kicker: txt(screen, ".es-site-scr-kicker"),
    amount: txt(screen, ".es-site-scr-amount"),
    cap: txt(screen, ".es-site-scr-cap"),
    rows: Array.from(screen.querySelectorAll(".es-site-scr-row")).map((r) => {
      const [a, b] = Array.from(r.children);
      return { left: (a?.textContent ?? "").trim(), right: (b?.textContent ?? "").trim(), quiet: r.classList.contains("es-site-scr-row-quiet") };
    }),
    log: txt(screen, ".es-site-scr-log"),
  };
}

/* ── the story's screens ──────────────────────────────────────── */

export type StoryText = {
  k1: string;
  q1: string;
  work: string;
  btn: string;
  k2: string;
  q2: string;
  rows: { name: string; sub: string; amt: string; total: boolean }[];
  k3: string;
  cap: string;
  note: string;
};

/** Read the story's HTML phone (Story.tsx): the words and fixed figures on its three screens. */
export function readStoryText(phone: ParentNode): StoryText {
  return {
    k1: txt(phone, ".es-site-pane-1 .es-site-scr-kicker"),
    q1: txt(phone, ".es-site-pane-1 .es-site-pane-q"),
    work: txt(phone, ".es-site-pane-1 .es-site-pane-work"),
    btn: txt(phone, ".es-site-pane-1 .es-site-pane-btn"),
    k2: txt(phone, ".es-site-pane-2 .es-site-scr-kicker"),
    q2: txt(phone, ".es-site-pane-2 .es-site-pane-q"),
    rows: Array.from(phone.querySelectorAll(".es-site-pane-2 .es-site-prow")).map((r) => {
      const name = r.firstElementChild;
      const small = name?.querySelector("small");
      const full = (name?.textContent ?? "").trim();
      const sub = (small?.textContent ?? "").trim();
      return {
        name: sub ? full.slice(0, full.length - sub.length).trim() : full,
        sub,
        amt: (r.lastElementChild?.textContent ?? "").trim(),
        total: r.classList.contains("es-site-prow-total"),
      };
    }),
    k3: txt(phone, ".es-site-pane-3 .es-site-scr-kicker"),
    cap: txt(phone, ".es-site-ringcap"),
    note: txt(phone, ".es-site-note"),
  };
}

/** What changes the story's picture: redraw only when this changes. Pure. */
export function storyKey(f: StoryFrame): string {
  const q = (n: number) => Math.round(n * 20);
  return [Math.round(f.x), f.typed, f.caret, q(f.tap), ...f.rows.map(q), f.num, q(f.note)].join("|");
}

/* ── drawing ──────────────────────────────────────────────────── */

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

function font(ctx: Ctx, weight: number, size: number, family: string, spacing = 0) {
  ctx.font = `${weight} ${size}px ${family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
}

function wrap(ctx: Ctx, text: string, max: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hline(ctx: Ctx, x0: number, x1: number, y: number, color: string, dash: number[] = []) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x0, y + 0.5);
  ctx.lineTo(x1, y + 0.5);
  ctx.stroke();
  ctx.restore();
}

function begin(ctx: Ctx) {
  ctx.setTransform(SCREEN.scale, 0, 0, SCREEN.scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, SCREEN.w, SCREEN.h);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
}

/** The hero's Today screen, as HeroLive.tsx lays it out. */
export function drawHero(ctx: Ctx, f: Fonts, s: HeroScreen) {
  begin(ctx);
  const L = 22;
  const R = SCREEN.w - 22;
  let y = SCREEN.top;
  font(ctx, 500, 11, f.mono, 1.5);
  ctx.fillStyle = C.ink3;
  ctx.fillText(s.kicker, L, y + 10);
  y += 14 + 16;
  font(ctx, 700, 60, f.display, -2.5);
  ctx.fillStyle = C.ink;
  ctx.fillText(s.amount, L, y + 48);
  y += 60 + 6;
  font(ctx, 400, 13, f.text);
  ctx.fillStyle = C.ink2;
  ctx.fillText(s.cap, L, y + 12);
  y += 18 + 22;
  hline(ctx, L, R, y, C.rule);
  y += 5;
  for (const r of s.rows) {
    font(ctx, 400, 14, f.text);
    ctx.fillStyle = r.quiet ? C.ink3 : C.ink;
    ctx.fillText(r.left, L, y + 25);
    font(ctx, 500, 14, f.mono);
    ctx.textAlign = "right";
    ctx.fillText(r.right, R, y + 25);
    ctx.textAlign = "left";
    y += 41;
    hline(ctx, L, R, y - 1, C.surface);
  }
  const by = SCREEN.h - 28 - 48;
  ctx.fillStyle = C.ink;
  roundRect(ctx, L, by, R - L, 48, 12);
  ctx.fill();
  font(ctx, 600, 15, f.text);
  ctx.fillStyle = C.paper;
  ctx.textAlign = "center";
  ctx.fillText(s.log, SCREEN.w / 2, by + 29);
  ctx.textAlign = "left";
}

const RING = { cx: 50, cy: 50, r: 38, dotX: 15.62, dotY: 66.18 };

/** The story's three screens side by side, slid by frame.x, as Story.tsx lays them out. */
export function drawStory(ctx: Ctx, f: Fonts, t: StoryText, fr: StoryFrame) {
  begin(ctx);
  const W = SCREEN.w;
  for (let pane = 0; pane < 3; pane++) {
    const ox = pane * W + fr.x;
    if (ox <= -W || ox >= W) continue;
    ctx.save();
    ctx.translate(ox, 0);
    ctx.beginPath();
    ctx.rect(0, 0, W, SCREEN.h);
    ctx.clip();
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, SCREEN.h);
    const L = 22;
    const R = W - 22;
    let y = SCREEN.top;
    const kicker = (s: string) => {
      font(ctx, 500, 11, f.mono, 1.5);
      ctx.fillStyle = C.ink3;
      ctx.fillText(s, L, y + 10);
      y += 14;
    };
    const question = (s: string) => {
      y += 12;
      font(ctx, 700, 28, f.display);
      ctx.fillStyle = C.ink;
      for (const line of wrap(ctx, s, R - L)) {
        ctx.fillText(line, L, y + 24);
        y += 31;
      }
      y += 12;
    };
    if (pane === 0) {
      kicker(t.k1);
      question(t.q1);
      ctx.fillStyle = C.surface;
      roundRect(ctx, L, y, R - L, 50, 10);
      ctx.fill();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      font(ctx, 700, 18, f.display);
      ctx.fillStyle = C.ink;
      const shown = `₹ ${fr.typed}`;
      ctx.fillText(shown, L + 14, y + 31);
      if (fr.caret) {
        const cx = L + 14 + ctx.measureText(shown).width + 3;
        ctx.fillRect(cx, y + 14, 2, 22);
      }
      y += 50 + 10;
      font(ctx, 500, 11, f.mono, 0.4);
      ctx.fillStyle = C.ink3;
      ctx.fillText(t.work, L, y + 10);
      const by = SCREEN.h - 26 - 50;
      ctx.fillStyle = C.surface;
      roundRect(ctx, L, by, R - L, 50, 12);
      ctx.fill();
      font(ctx, 600, 15, f.text);
      ctx.fillStyle = C.ink;
      ctx.textAlign = "center";
      ctx.fillText(t.btn, W / 2, by + 30);
      ctx.textAlign = "left";
      if (fr.tap > 0.01) {
        ctx.globalAlpha = fr.tap * 0.45;
        ctx.fillStyle = C.deep;
        ctx.beginPath();
        ctx.arc(R - 30 - 13, by + 14 + 13, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (pane === 1) {
      kicker(t.k2);
      question(t.q2);
      t.rows.forEach((r, i) => {
        const a = fr.rows[i] ?? 1;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(0, (1 - a) * 10);
        const h = r.sub ? 58 : 46;
        font(ctx, 400, r.total ? 14 : 15, f.text);
        ctx.fillStyle = r.total ? C.ink2 : C.ink;
        ctx.fillText(r.name, L, y + 13 + 15);
        if (r.sub) {
          font(ctx, 400, 12, f.text);
          ctx.fillStyle = C.ink3;
          ctx.fillText(r.sub, L, y + 13 + 32);
        }
        font(ctx, 500, r.total ? 14 : 15, f.mono);
        ctx.fillStyle = r.total ? C.ink2 : C.ink;
        ctx.textAlign = "right";
        ctx.fillText(r.amt, R, y + 13 + 15);
        ctx.textAlign = "left";
        if (!r.total) hline(ctx, L, R, y + h - 1, C.rule, [3, 3]);
        ctx.restore();
        y += h;
      });
    } else {
      kicker(t.k3);
      y += 34;
      const s = 2;
      const ox2 = (W - 200) / 2;
      const px = (v: number) => ox2 + v * s;
      const py = (v: number) => y + v * s;
      const dotA = Math.atan2(RING.dotY - RING.cy, RING.dotX - RING.cx);
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = C.ruleStrong;
      ctx.lineWidth = 5.5 * s;
      ctx.setLineDash([0.01, 8.1 * s]);
      ctx.beginPath();
      ctx.arc(px(RING.cx), py(RING.cy), RING.r * s, dotA, -Math.PI / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 10 * s;
      ctx.beginPath();
      ctx.arc(px(RING.cx), py(RING.cy), RING.r * s, -Math.PI / 2, dotA);
      ctx.stroke();
      ctx.fillStyle = C.accent;
      ctx.strokeStyle = C.paper;
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.arc(px(RING.dotX), py(RING.dotY), 6.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      font(ctx, 700, 32, f.display, -1);
      ctx.fillStyle = C.ink;
      ctx.textAlign = "center";
      ctx.fillText(`₹${formatINR(fr.num)}`, W / 2, y + 100 - 2);
      font(ctx, 400, 12, f.text);
      ctx.fillStyle = C.ink2;
      wrap(ctx, t.cap, 100).forEach((line, i) => ctx.fillText(line, W / 2, y + 100 + 18 + i * 15.6));
      ctx.textAlign = "left";
      y += 200 + 22;
      ctx.globalAlpha = fr.note;
      hline(ctx, L, R, y, C.ink3, [3, 3]);
      font(ctx, 400, 13, f.text);
      ctx.fillStyle = C.ink2;
      const lines = wrap(ctx, t.note, R - L);
      lines.forEach((line, i) => ctx.fillText(line, L, y + 12 + 13 + i * 18.2));
      hline(ctx, L, R, y + 24 + lines.length * 18.2, C.rule, [3, 3]);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
