import { EXAMPLE_AFTER, EXAMPLE_BEFORE } from "@/lib/landing";

/**
 * What the "How it works" phone shows at scroll progress p (0 to 1). Pure.
 *
 * Moved here from the old siteMotion.ts. The 3D phone (phoneScene.ts) draws
 * its screen from this frame: GSAP ScrollTrigger (fx.ts) scrubs p over the
 * three steps. The figures are the example's, from src/lib/landing.ts: the
 * typed income builds up to 55,000, and the number settles from
 * EXAMPLE_BEFORE (1,774) to EXAMPLE_AFTER (1,225).
 *
 * storyFrame(1) is the finished still. The HTML phone in Story.tsx shows
 * exactly that frame, for no script, no WebGL and reduced motion.
 */

/** At this width and under, the story column is not sticky. */
export const STORY_NARROW = 900;
/**
 * Under this height the story stacks too, whatever the width: a phone held
 * sideways (932x430) or a short laptop window is wide enough for two columns
 * but too short for the pinned phone. site.css has the same two numbers.
 */
export const STORY_SHORT = 560;
/** The media queries fx.ts scrubs the story under (pinned, or stacked). */
export const STORY_PINNED = `(min-width: ${STORY_NARROW + 1}px) and (min-height: ${STORY_SHORT}px)`;
export const STORY_STACKED = `(max-width: ${STORY_NARROW}px), (max-height: ${STORY_SHORT - 1}px)`;
/** Does a w x h viewport pin the story? */
export const storyPinned = (w: number, h: number) => w > STORY_NARROW && h >= STORY_SHORT;

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Smoothstep from 0 at e0 to 1 at e1. */
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const TYPED = ["5", "55", "550", "5,500", "55,000"];

export type StoryFrame = ReturnType<typeof storyFrame>;

export function storyFrame(p: number) {
  const lean = 1 - smooth(0.05, 0.55, p);
  const k = Math.min(4, Math.floor(clamp(p / 0.16, 0, 1) * 5 - 0.001));
  const drop = smooth(0.74, 0.92, p);
  const rowAt = (at: number) => smooth(at, at + 0.06, p);
  return {
    /** Strip offset in screen px: two slides of 276px, at progress .27-.39 and .60-.72. */
    x: Math.round(-(smooth(0.27, 0.39, p) + smooth(0.6, 0.72, p)) * 276 * 10) / 10 + 0,
    rotY: -12 * lean,
    rotX: 4 * lean,
    typed: p <= 0 ? "" : TYPED[Math.max(0, k)],
    caret: p < 0.2 ? 1 : 0,
    tap: Math.sin(clamp((p - 0.2) / 0.08, 0, 1) * Math.PI) * 0.9,
    rows: [rowAt(0.42), rowAt(0.48), rowAt(0.54)],
    num: Math.round(EXAMPLE_BEFORE - (EXAMPLE_BEFORE - EXAMPLE_AFTER) * drop),
    note: smooth(0.88, 0.97, p),
    /** The step in view: 1 below .33, 2 below .66, else 3. */
    step: p < 0.33 ? 1 : p < 0.66 ? 2 : 3,
  };
}
