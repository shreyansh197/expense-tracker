/**
 * The paper behind the landing page: GLSL and the pure helpers around it.
 * paperScene.ts feeds these to three.js. Nothing here touches the DOM or
 * three, so it is unit-tested (src/__tests__/landingGl.contract.test.ts).
 *
 * Uniforms you may tune (paperScene.ts → PAPER_DEFAULTS):
 *   uGrainIntensity  0..1   cotton fibres and tooth. 0 = smooth paper.
 *   uMouse           -1..1  light tilt, like tilting heavy paper under a desk
 *                           lamp. Fine pointers only; touch gets a slow
 *                           scroll-driven sway; reduced motion is fixed.
 *   uScrollProgress  0..1   the page's scroll, scrubbed by GSAP ScrollTrigger
 *                           (fx.ts). Ink washes bloom as their band nears the
 *                           middle of the screen.
 *   uWashStrength    0..1   how much ink the washes carry.
 *   uPulse           x, y (0..1 from top left), age (s), strength: the
 *                           paper-press ripple when a stamp lands.
 *   uShadeFloor      at most MAX_SHADE_FLOOR. The darkest the paper may get,
 *                           as a fraction of paper: the shader clamps every
 *                           channel to paper x (1 - floor), so text contrast
 *                           is never below the contract's numbers.
 *
 * Colours go in as raw sRGB components and come out as is (ShaderMaterial
 * skips colour management), so the base tone is exactly #eeeae1.
 */

/** Paper, ink and the deep accent, as sRGB 0..255: the tokens in site.css. */
export const PAPER_RGB = [0xee, 0xea, 0xe1] as const;
export const INK_RGB = [0x16, 0x15, 0x0f] as const;
export const DEEP_RGB = [0x8b, 0x4a, 0x34] as const;

/**
 * At 3% rule-strong (#8a8374) would fall to 2.94:1 on the darkest paper, so 2%
 * is the ceiling on darkening.
 */
export const MAX_SHADE_FLOOR = 0.02;
export const MAX_LIGHT_CEIL = 0.03;
/** A stamp's ripple lasts this long (s). */
export const PULSE_LIFE = 1.4;
/** The most ink-wash anchors the shader takes. */
export const MAX_WASH = 8;

export const PAPER_DEFAULTS = {
  grainIntensity: 0.55,
  washStrength: 1,
  shadeFloor: MAX_SHADE_FLOOR,
  lightCeil: 0.025,
};

export type PaperUniforms = {
  grainIntensity: number;
  mouse: [number, number];
  scrollProgress: number;
  washStrength: number;
  shadeFloor: number;
  lightCeil: number;
};

const c = (x: number, lo: number, hi: number) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo);

/** Keep every uniform in its safe range, whatever a caller passes. */
export function clampUniforms(u: PaperUniforms): PaperUniforms {
  return {
    grainIntensity: c(u.grainIntensity, 0, 1),
    mouse: [c(u.mouse[0], -1, 1), c(u.mouse[1], -1, 1)],
    scrollProgress: c(u.scrollProgress, 0, 1),
    washStrength: c(u.washStrength, 0, 1),
    shadeFloor: c(u.shadeFloor, 0, MAX_SHADE_FLOOR),
    lightCeil: c(u.lightCeil, 0, MAX_LIGHT_CEIL),
  };
}

/** The darkest paper the shader can output for a floor, as sRGB 0..255. */
export function darkestPaper(floor = PAPER_DEFAULTS.shadeFloor): [number, number, number] {
  const f = c(floor, 0, MAX_SHADE_FLOOR);
  return PAPER_RGB.map((v) => v * (1 - f)) as [number, number, number];
}

/** Device pixels per CSS pixel: at most 2, 1.5 on small phones, 1 once frames run slow. */
export function pickDpr(deviceDpr: number, cssWidth: number, slow = false): number {
  const d = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  if (slow) return 1;
  return Math.min(d, cssWidth < 600 ? 1.5 : 2);
}

/** Pointer at (x, y) in a w x h viewport → light tilt, -1..1 each way (y up). */
export function tiltFromPointer(x: number, y: number, w: number, h: number): [number, number] {
  return [c((x / Math.max(1, w)) * 2 - 1, -1, 1), c(1 - (y / Math.max(1, h)) * 2, -1, 1)];
}

/** Touch screens: a very gentle sway from the scroll instead of the pointer. */
export function tiltFromScroll(p: number): [number, number] {
  const t = c(p, 0, 1) * Math.PI * 2;
  return [Math.sin(t) * 0.22, Math.cos(t) * 0.12];
}

/** A ripple's envelope at `age` seconds: 0 when over. */
export function pulseEnvelope(age: number) {
  if (!(age >= 0) || age >= PULSE_LIFE) return 0;
  return Math.exp(-age * 2.6);
}

/** sRGB 0..255 → 0..1, for a vec3 uniform. */
export const unit = (rgb: readonly number[]) => rgb.map((v) => v / 255) as [number, number, number];

export const PAPER_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/*
 * Precision: highp where the GPU has it in fragment shaders, else mediump
 * (some older mobile GPUs). PAPER_LITE (set by paperScene.ts on touch
 * devices and once frames run slow) halves the noise octaves and drops the
 * washes' ragged edge: about a third of the work, the same look at a glance.
 */
export const PAPER_FRAG = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#ifdef PAPER_LITE
#define OCTAVES 2
#else
#define OCTAVES 4
#endif
varying vec2 vUv;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uGrainIntensity;
uniform vec2 uMouse;
uniform float uScrollProgress;
uniform float uPageSpan;
uniform vec4 uWash[${MAX_WASH}];
uniform int uWashCount;
uniform float uWashStrength;
uniform vec4 uPulse;
uniform vec3 uPaper;
uniform vec3 uInkTone;
uniform vec3 uDeepTone;
uniform float uShadeFloor;
uniform float uLightCeil;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < OCTAVES; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}
float streak(vec2 p, vec2 d, float along, float across, float off) {
  return noise(vec2(dot(p, d) * along, dot(p, vec2(-d.y, d.x)) * across) + off);
}
/* Cotton paper: a soft pulp, long thin fibres in three directions, fine tooth. */
float paper(vec2 p) {
  float pulp = fbm(p * 0.03);
  float s = streak(p, vec2(0.94, 0.34), 0.06, 0.85, 0.0)
          + streak(p, vec2(-0.42, 0.91), 0.05, 0.75, 7.1)
          + streak(p, vec2(0.71, -0.70), 0.07, 0.95, 3.7);
  float fib = smoothstep(0.66, 0.92, s / 3.0);
  float tooth = noise(p * 0.85) - 0.5;
  return pulp * 0.55 + fib * 0.5 + tooth * 0.2;
}

void main() {
  vec2 css = gl_FragCoord.xy / uDpr;
  vec2 uv = css / uResolution;
  float aspect = uResolution.x / uResolution.y;

  /* the stamp's paper-press ripple: a ring that runs out and fades */
  float ring = 0.0;
  vec2 dir = vec2(0.0);
  if (uPulse.w > 0.0) {
    vec2 dv = (uv - vec2(uPulse.x, 1.0 - uPulse.y)) * vec2(aspect, 1.0);
    float dist = length(dv);
    float radius = uPulse.z * 0.5;
    float band = exp(-pow((dist - radius) * 26.0, 2.0));
    ring = band * uPulse.w * exp(-uPulse.z * 2.6) * sin((dist - radius) * 70.0);
    dir = dist > 0.0001 ? dv / dist : vec2(0.0);
  }
  /* a few pixels of press */
  vec2 q = css + dir * ring * 4.0;

  float g = uGrainIntensity;
  float h = paper(q);
  float hx = paper(q + vec2(1.0, 0.0)) - h;
  float hy = paper(q + vec2(0.0, 1.0)) - h;
  vec3 n = normalize(vec3(-hx * g * 2.4 - dir.x * ring * 0.6, -hy * g * 2.4 - dir.y * ring * 0.6, 1.0));

  /* the desk lamp: a light that tilts with the paper, and its broad pool */
  vec3 L = normalize(vec3(uMouse.x * 0.55 - 0.2, uMouse.y * 0.55 + 0.35, 1.0));
  float diff = dot(n, L) - L.z;
  vec2 lamp = vec2(0.3 + uMouse.x * 0.18, 0.85 + uMouse.y * 0.12);
  float pool = 1.0 - smoothstep(0.0, 1.3, length((uv - lamp) * vec2(aspect, 1.0)));
  float shade = diff * 0.9 + (pool - 0.55) * 0.035 + (h - 0.5) * 0.03 * g;
  vec3 col = uPaper * (1.0 + shade);

  /* ink washes, anchored to the page's light bands, blooming as they pass mid-screen */
  float top = uScrollProgress * uPageSpan;
  float pageY = (1.0 - uv.y) + top;
  for (int i = 0; i < ${MAX_WASH}; i++) {
    if (i >= uWashCount) break;
    vec4 w = uWash[i];
    float bloom = 1.0 - smoothstep(0.0, 0.95, abs(w.y - top - 0.5));
    if (bloom <= 0.0) continue;
    vec2 d = vec2((uv.x - w.x) * aspect, pageY - w.y);
    float r = w.z * (0.6 + 0.4 * bloom);
#ifdef PAPER_LITE
    float edge = (noise(css * 0.005 + float(i) * 13.1) - 0.5) * 0.5 * r;
#else
    float edge = (fbm(css * 0.005 + float(i) * 13.1) - 0.5) * 0.5 * r;
#endif
    float dl = length(d) + edge;
    float body = 1.0 - smoothstep(r * 0.35, r, dl);
    float rim = smoothstep(r * 0.6, r * 0.92, dl) * (1.0 - smoothstep(r * 0.92, r * 1.02, dl));
    vec3 tone = mix(uInkTone, uDeepTone, w.w);
    col = mix(col, tone, (body * 0.016 + rim * 0.012) * bloom * uWashStrength);
  }

  vec3 floorC = uPaper * (1.0 - uShadeFloor);
  vec3 ceilC = min(uPaper * (1.0 + uLightCeil), vec3(1.0));
  gl_FragColor = vec4(clamp(col, floorC, ceilC), 1.0);
}
`;
