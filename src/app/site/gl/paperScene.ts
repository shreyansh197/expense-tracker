import { Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer, OrthographicCamera } from "three";
import {
  DEEP_RGB,
  INK_RGB,
  MAX_WASH,
  PAPER_DEFAULTS,
  PAPER_FRAG,
  PAPER_RGB,
  PAPER_VERT,
  PULSE_LIFE,
  clampUniforms,
  pickDpr,
  pulseEnvelope,
  tiltFromPointer,
  tiltFromScroll,
  unit,
} from "./paperShader";
import { SLOW_FRAME_MS, canUseThree, glSupport, paperLite, significantResize } from "./compat";

/**
 * The fixed WebGL paper behind the landing page (loaded on demand by
 * PaperGL.tsx; never part of the server render).
 *
 * One full-screen triangle pair, one draw per frame, and only when something
 * changed: the scroll (from GSAP, setScroll), the pointer tilt settling, a
 * stamp's ripple, or a resize. At rest nothing runs. The loop stops while the
 * tab is hidden or the WebGL context is lost. With reduced motion there is no
 * loop at all: one still frame with a fixed light and no washes, redrawn only
 * on resize.
 *
 * While the canvas is live, <html> carries .es-site-gl. That class (site.css)
 * makes the light bands let the paper through. It is removed if the context
 * is lost for good or the scene is disposed, so the CSS paper comes back.
 */

export type PaperScene = {
  setScroll: (p: number) => void;
  pulse: (x: number, y: number, strength?: number) => void;
  /** Recompute the ink-wash anchors (call after layout changes). */
  measure: () => void;
  dispose: () => void;
};

/** The light bands the washes bloom behind: [selector, x (0..1), tone (0 ink, 1 deep)]. */
const WASH_BANDS: [string, number, number][] = [
  [".es-site-hero", 0.78, 0.2],
  [".es-site-get", 0.15, 0.8],
  [".es-site-how", 0.85, 0.1],
  [".es-site-ridge", 0.12, 0.6],
  [".es-site-wish", 0.8, 0.9],
  [".es-site-keeps", 0.2, 0.15],
  [".es-site-install", 0.82, 0.7],
  [".es-site-faq", 0.18, 0.3],
];

/** three.js (r163+) draws only on WebGL2; WebGL1 browsers keep the CSS paper (compat.ts). */
export function webglAvailable(doc: Document): boolean {
  return canUseThree(glSupport(doc));
}

export function startPaperScene(doc: Document, opts: { reduced: boolean }): PaperScene | null {
  const win = doc.defaultView;
  const root = doc.querySelector<HTMLElement>(".es-site");
  if (!win || !root || !webglAvailable(doc)) return null;
  const { reduced } = opts;
  const fine = win.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const canvas = doc.createElement("canvas");
  canvas.className = "es-site-gl-canvas";
  canvas.setAttribute("aria-hidden", "true");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
  } catch {
    return null;
  }

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const wash = Array.from({ length: MAX_WASH }, () => new Vector4());
  const uniforms = {
    uResolution: { value: new Vector2(1, 1) },
    uDpr: { value: 1 },
    uGrainIntensity: { value: PAPER_DEFAULTS.grainIntensity },
    uMouse: { value: new Vector2(0, 0) },
    uScrollProgress: { value: 0 },
    uPageSpan: { value: 1 },
    uWash: { value: wash },
    uWashCount: { value: 0 },
    uWashStrength: { value: reduced ? 0 : PAPER_DEFAULTS.washStrength },
    uPulse: { value: new Vector4(0, 0, 0, 0) },
    uPaper: { value: new Vector3(...unit(PAPER_RGB)) },
    uInkTone: { value: new Vector3(...unit(INK_RGB)) },
    uDeepTone: { value: new Vector3(...unit(DEEP_RGB)) },
    uShadeFloor: { value: PAPER_DEFAULTS.shadeFloor },
    uLightCeil: { value: PAPER_DEFAULTS.lightCeil },
  };
  // Touch devices (phones, iPads: mobile GPUs, many pixels) get the cheaper paper from the start.
  const material = new ShaderMaterial({ vertexShader: PAPER_VERT, fragmentShader: PAPER_FRAG, uniforms, depthTest: false, depthWrite: false });
  const setLite = (on: boolean) => {
    material.defines = on ? { PAPER_LITE: 1 } : {};
    material.needsUpdate = true;
  };
  setLite(paperLite(fine, false));
  const geometry = new PlaneGeometry(2, 2);
  scene.add(new Mesh(geometry, material));

  // ── state ──
  let scroll = 0;
  let mouse: [number, number] = [0, 0];
  let mouseTarget: [number, number] = [0, 0];
  let pulse = { x: 0, y: 0, t0: -1, strength: 0 };
  let raf = 0;
  let lost = false;
  let disposed = false;
  let slowFrames = 0;
  let slow = false;
  let lastFrameAt = 0;
  let size = { w: 0, h: 0 };

  const applyUniforms = () => {
    const u = clampUniforms({
      grainIntensity: uniforms.uGrainIntensity.value,
      mouse,
      scrollProgress: scroll,
      washStrength: uniforms.uWashStrength.value,
      shadeFloor: uniforms.uShadeFloor.value,
      lightCeil: uniforms.uLightCeil.value,
    });
    uniforms.uMouse.value.set(u.mouse[0], u.mouse[1]);
    uniforms.uScrollProgress.value = u.scrollProgress;
    uniforms.uShadeFloor.value = u.shadeFloor;
    uniforms.uLightCeil.value = u.lightCeil;
    const age = pulse.t0 < 0 ? -1 : (win.performance.now() - pulse.t0) / 1000;
    const env = pulseEnvelope(age);
    uniforms.uPulse.value.set(pulse.x, pulse.y, Math.max(0, age), env > 0 ? pulse.strength : 0);
  };

  const draw = () => {
    if (lost || disposed || doc.hidden) return;
    const t0 = win.performance.now();
    applyUniforms();
    renderer.render(scene, camera);
    // Frame-time guard: a slow GPU drops to 1 device pixel per CSS pixel and the cheap shader.
    if (!slow && !reduced && win.performance.now() - t0 > 24 && ++slowFrames > 8) goSlow();
  };

  const goSlow = () => {
    slow = true;
    setLite(true);
    resize(true);
  };

  /** One frame now, and more only while the tilt settles or a ripple runs. */
  const frame = (now: number) => {
    raf = 0;
    if (lost || disposed || doc.hidden) return;
    // The CPU time of render() says little about the GPU (it draws later), so also
    // watch the gap between back-to-back frames: if it keeps going past ~25 fps, go cheap.
    if (lastFrameAt && !slow && now - lastFrameAt > SLOW_FRAME_MS && now - lastFrameAt < 250 && ++slowFrames > 8) goSlow();
    mouse = [mouse[0] + (mouseTarget[0] - mouse[0]) * 0.08, mouse[1] + (mouseTarget[1] - mouse[1]) * 0.08];
    const settling = Math.abs(mouse[0] - mouseTarget[0]) + Math.abs(mouse[1] - mouseTarget[1]) > 0.002;
    if (!settling) mouse = [...mouseTarget];
    const rippling = pulse.t0 >= 0 && (win.performance.now() - pulse.t0) / 1000 < PULSE_LIFE;
    draw();
    if (settling || rippling) {
      lastFrameAt = now;
      raf = win.requestAnimationFrame(frame);
    } else lastFrameAt = 0;
  };
  const request = () => {
    if (reduced) return;
    if (!raf) raf = win.requestAnimationFrame(frame);
  };

  const measure = () => {
    // One "screen" is the canvas's own height (the large viewport on phones, see site.css).
    const vh = size.h || win.innerHeight || 1;
    const max = Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
    uniforms.uPageSpan.value = max / vh;
    let n = 0;
    if (!reduced) {
      const sy = win.scrollY;
      for (const [sel, x, tone] of WASH_BANDS) {
        const el = doc.querySelector(sel);
        if (!el || n >= MAX_WASH) continue;
        const r = el.getBoundingClientRect();
        if (r.height <= 0) continue;
        wash[n++].set(x, (r.top + sy + r.height / 2) / vh, Math.min(0.9, Math.max(0.35, r.height / vh / 2)), tone);
      }
    }
    uniforms.uWashCount.value = n;
  };

  const resize = (force = false) => {
    // The canvas's CSS box (100lvh on phones: it does not change as the
    // address bar shows and hides). Before it is in the page, the window.
    const w = canvas.clientWidth || win.innerWidth;
    const h = canvas.clientHeight || win.innerHeight;
    // On touch, the URL bar showing and hiding changes only the height a
    // little: the canvas is stretched by CSS, and nothing is rebuilt.
    if (!force && !significantResize(size, { w, h }, fine)) return;
    size = { w, h };
    const dpr = pickDpr(win.devicePixelRatio, w, slow);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    uniforms.uResolution.value.set(w, h);
    uniforms.uDpr.value = dpr;
    measure();
    if (reduced) draw();
    else request();
  };

  // ── events ──
  let resizeTimer = 0;
  const onResize = () => {
    win.clearTimeout(resizeTimer);
    resizeTimer = win.setTimeout(() => resize(), 150);
  };
  const onPointer = (e: PointerEvent) => {
    mouseTarget = tiltFromPointer(e.clientX, e.clientY, win.innerWidth, win.innerHeight);
    request();
  };
  const onVisibility = () => {
    if (doc.hidden) {
      if (raf) win.cancelAnimationFrame(raf);
      raf = 0;
      lastFrameAt = 0;
    } else if (reduced) draw();
    else request();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    lastFrameAt = 0;
    doc.documentElement.classList.remove("es-site-gl");
  };
  const onRestored = () => {
    lost = false;
    doc.documentElement.classList.add("es-site-gl");
    resize(true);
    draw();
  };

  win.addEventListener("resize", onResize, { passive: true });
  win.addEventListener("orientationchange", onResize, { passive: true });
  doc.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  if (!reduced && fine) win.addEventListener("pointermove", onPointer, { passive: true });

  root.prepend(canvas);
  resize(true);
  draw();
  // Only now that a frame is on the canvas do the bands open up.
  doc.documentElement.classList.add("es-site-gl");

  return {
    setScroll(p: number) {
      scroll = p;
      if (!fine && !reduced) mouseTarget = tiltFromScroll(p);
      request();
    },
    pulse(x: number, y: number, strength = 1) {
      if (reduced) return;
      pulse = { x: x / Math.max(1, win.innerWidth), y: y / Math.max(1, win.innerHeight), t0: win.performance.now(), strength: Math.min(1, Math.max(0, strength)) };
      request();
    },
    measure() {
      measure();
      if (reduced) draw();
      else request();
    },
    dispose() {
      disposed = true;
      if (raf) win.cancelAnimationFrame(raf);
      win.clearTimeout(resizeTimer);
      win.removeEventListener("resize", onResize);
      win.removeEventListener("orientationchange", onResize);
      doc.removeEventListener("visibilitychange", onVisibility);
      win.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      doc.documentElement.classList.remove("es-site-gl");
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
