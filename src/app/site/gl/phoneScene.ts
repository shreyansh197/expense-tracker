import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { pickDpr } from "./paperShader";
import { canUseThree, glSupport } from "./compat";
import { SCREEN, drawHero, drawStory, readFonts, readHeroScreen, readStoryText, storyKey, type Fonts, type StoryText } from "./phoneScreens";
import { storyFrame } from "./storyFrame";

/**
 * The 3D phone: a generic modern handset (rounded slab, satin metal band,
 * side buttons, a camera pill, thin black border). No maker's logo or
 * wordmark. Its screen is a canvas texture drawn from the page's own HTML
 * phones (phoneScreens.ts).
 *
 * One renderer and one canvas serve both places it appears: the hero
 * (.es-site-hp) and "How it works" (.es-site-stk). The canvas moves into
 * whichever is on screen, and draws nothing while neither is. Frames are
 * drawn on demand: on a scrub step, a slider change, or while the pointer
 * tilt settles. The HTML phones stay in the markup and come back if this
 * fails, the context is lost, or the scene is disposed. That is also what
 * no script and reduced motion get.
 */

export type PhoneScene = {
  /** "How it works" scrub progress, 0 to 1 (from fx.ts). */
  setStory: (p: number) => void;
  /** The hero phone's pose in degrees (from fx.ts's settle-in). */
  setHero: (rotY: number, rotX: number) => void;
  dispose: () => void;
};

/** The canvas reaches this far past its box on every side (site.css .es-site-phone3d), for the shadow. */
const BLEED = 64;
/** Model units: 1.5 tall, like 620px. */
const BODY = { w: 0.72, h: 1.5, d: 0.07, r: 0.115, bevel: 0.012 };
const GLASS_INSET = 0.008;
const SCREEN_SIZE = { w: 0.672, h: (0.672 * SCREEN.h) / SCREEN.w, r: 0.09 };

function rounded(w: number, h: number, r: number) {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** A flat rounded rectangle whose UVs run 0..1 across it. */
function roundedPlane(w: number, h: number, r: number) {
  const g = new ShapeGeometry(rounded(w, h, r), 12);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  return g;
}

export function startPhoneScene(doc: Document, opts: { onFirstFrame?: (canvas: HTMLCanvasElement, hero: boolean) => void } = {}): PhoneScene | null {
  const win = doc.defaultView;
  const heroHost = doc.querySelector<HTMLElement>(".es-site-hp");
  const storyHost = doc.querySelector<HTMLElement>(".es-site-stk");
  const heroScreen = doc.querySelector<HTMLElement>(".es-site-hp .es-site-screen");
  const storyPhone = doc.querySelector<HTMLElement>(".es-site-sphone");
  if (!win || !heroHost || !storyHost || !heroScreen || !storyPhone) return null;
  // three.js needs WebGL2: anything less keeps the HTML phones (no error in the console).
  if (!canUseThree(glSupport(doc))) return null;
  const fine = win.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const canvas = doc.createElement("canvas");
  canvas.className = "es-site-phone3d";
  canvas.setAttribute("aria-hidden", "true");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  // ── the model ──
  const geos: BufferGeometry[] = [];
  const mats: Material[] = [];
  const texs: Texture[] = [];
  const keep = <T extends BufferGeometry | Material | Texture>(x: T, list: T[]) => (list.push(x), x);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  scene.environment = env;
  texs.push(env);

  const key = new DirectionalLight(0xffffff, 1.4);
  key.position.set(-2, 3, 4);
  scene.add(key);

  const metal = keep(new MeshStandardMaterial({ color: new Color("#8a8374"), metalness: 0.9, roughness: 0.3 }), mats);
  const backGlass = keep(new MeshStandardMaterial({ color: new Color("#1d1b16"), metalness: 0.2, roughness: 0.35 }), mats);
  const frontGlass = keep(new MeshStandardMaterial({ color: new Color("#16150f"), metalness: 0.1, roughness: 0.12 }), mats);
  const pillMat = keep(new MeshBasicMaterial({ color: new Color("#16150f") }), mats);

  const phone = new Group();
  const inner = BODY.w - BODY.bevel * 2;
  const body = new Mesh(
    keep(
      new ExtrudeGeometry(rounded(inner, BODY.h - BODY.bevel * 2, BODY.r - BODY.bevel), {
        depth: BODY.d - BODY.bevel * 2,
        bevelEnabled: true,
        bevelThickness: BODY.bevel,
        bevelSize: BODY.bevel,
        bevelSegments: 4,
        curveSegments: 16,
      }),
      geos,
    ),
    [backGlass, metal],
  );
  body.position.z = -(BODY.d - BODY.bevel * 2) / 2;
  phone.add(body);
  const front = BODY.d / 2;

  const glass = new Mesh(keep(roundedPlane(BODY.w - GLASS_INSET * 2, BODY.h - GLASS_INSET * 2, BODY.r - GLASS_INSET), geos), frontGlass);
  glass.position.z = front + 0.0004;
  phone.add(glass);

  const screenCanvas = doc.createElement("canvas");
  screenCanvas.width = SCREEN.w * SCREEN.scale;
  screenCanvas.height = SCREEN.h * SCREEN.scale;
  const ctx = screenCanvas.getContext("2d");
  if (!ctx) {
    renderer.dispose();
    return null;
  }
  const tex = keep(new CanvasTexture(screenCanvas), texs);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const screenMat = keep(new MeshBasicMaterial({ map: tex, toneMapped: false }), mats);
  const screen = new Mesh(keep(roundedPlane(SCREEN_SIZE.w, SCREEN_SIZE.h, SCREEN_SIZE.r), geos), screenMat);
  screen.position.z = front + 0.0008;
  phone.add(screen);

  // the camera pill: 84 x 24 screen px, 12px from the top
  const k = SCREEN_SIZE.w / SCREEN.w;
  const pill = new Mesh(keep(roundedPlane(84 * k, 24 * k, 12 * k), geos), pillMat);
  pill.position.set(0, SCREEN_SIZE.h / 2 - (12 + 12) * k, front + 0.0012);
  phone.add(pill);

  // side buttons: action and two volume keys on the left, power on the right
  const btn = (len: number, y: number, side: -1 | 1) => {
    const m = new Mesh(keep(new BoxGeometry(0.012, len, 0.026), geos), metal);
    m.position.set(side * (BODY.w / 2 + 0.003), y, 0);
    phone.add(m);
  };
  btn(0.07, 0.47, -1);
  btn(0.12, 0.32, -1);
  btn(0.12, 0.17, -1);
  btn(0.2, 0.3, 1);

  // a soft contact shadow behind, down and to the right, like the HTML phone's
  const shadowCanvas = doc.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext("2d")!;
  const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, "rgba(22, 21, 15, 0.34)");
  grad.addColorStop(0.55, "rgba(22, 21, 15, 0.16)");
  grad.addColorStop(1, "rgba(22, 21, 15, 0)");
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = keep(new CanvasTexture(shadowCanvas), texs);
  const shadow = new Mesh(keep(new PlaneGeometry(1.05, 1.85), geos), keep(new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }), mats));
  shadow.position.set(0.07, -0.08, -0.12);
  const rig = new Group();
  rig.add(shadow);
  rig.add(phone);
  scene.add(rig);

  const camera = new PerspectiveCamera(24, 1, 0.1, 20);

  // ── screens ──
  let fonts: Fonts = readFonts(doc);
  let story: StoryText = readStoryText(storyPhone);
  let mode: "hero" | "story" | null = null;
  let storyP = 1;
  let lastKey = "";
  const drawScreen = () => {
    if (mode === "hero") drawHero(ctx, fonts, readHeroScreen(heroScreen));
    else drawStory(ctx, fonts, story, storyFrame(storyP));
    tex.needsUpdate = true;
  };

  // ── pose ──
  let hero = { rotY: -7, rotX: 3 };
  let tilt = [0, 0];
  let tiltTarget = [0, 0];
  const deg = Math.PI / 180;
  const pose = () => {
    if (mode === "hero") {
      phone.rotation.set((hero.rotX + tilt[1]) * deg, (hero.rotY + tilt[0]) * deg, 0);
    } else {
      const f = storyFrame(storyP);
      phone.rotation.set(f.rotX * deg, f.rotY * deg, 0);
    }
  };

  // ── size: the phone fills the host as the HTML phone does (top-aligned) ──
  let host: HTMLElement | null = null;
  let hostSize = { w: 0, h: 0 };
  const fit = () => {
    if (!host) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w === 0 || h === 0) return;
    hostSize = { w, h };
    const cw = w + BLEED * 2;
    const ch = h + BLEED * 2;
    const dpr = pickDpr(win.devicePixelRatio, win.innerWidth);
    renderer.setPixelRatio(dpr);
    renderer.setSize(cw, ch, false);
    // On short screens site.css scales the story's phone by --s-k (and its box with it); the hero's box shrinks itself.
    const k = host === storyHost ? parseFloat(win.getComputedStyle(host).getPropertyValue("--s-k")) || 1 : 1;
    const phonePx = Math.min(620 * k, h - 20, (w - 24) * (BODY.h / BODY.w));
    const unitsPerPx = BODY.h / phonePx;
    const visH = ch * unitsPerPx;
    camera.aspect = cw / ch;
    camera.position.set(0, 0, visH / 2 / Math.tan((camera.fov * deg) / 2));
    camera.updateProjectionMatrix();
    // top-aligned in the box: the phone's centre sits half a phone (plus 8px) below the box's top
    rig.position.y = (ch / 2 - (BLEED + phonePx / 2 + 8)) * unitsPerPx;
  };

  // ── drawing on demand ──
  let raf = 0;
  let lost = false;
  let disposed = false;
  let shown = false;
  const frame = () => {
    raf = 0;
    if (!mode || lost || disposed || doc.hidden) return;
    tilt = [tilt[0] + (tiltTarget[0] - tilt[0]) * 0.1, tilt[1] + (tiltTarget[1] - tilt[1]) * 0.1];
    const settling = Math.abs(tilt[0] - tiltTarget[0]) + Math.abs(tilt[1] - tiltTarget[1]) > 0.01;
    pose();
    renderer.render(scene, camera);
    if (!shown) {
      // The HTML phones give way only once the 3D one has a frame up.
      shown = true;
      if (opts.onFirstFrame) opts.onFirstFrame(canvas, mode === "hero");
      else doc.documentElement.classList.add("es-site-gl3d");
    }
    if (settling && mode === "hero") raf = win.requestAnimationFrame(frame);
  };
  const request = () => {
    if (!raf) raf = win.requestAnimationFrame(frame);
  };

  const activate = (next: "hero" | "story" | null) => {
    if (next === mode) return;
    mode = next;
    if (!next) return;
    host?.classList.remove("es-site-host3d");
    host = next === "hero" ? heroHost : storyHost;
    host.classList.add("es-site-host3d");
    host.appendChild(canvas);
    fit();
    lastKey = "";
    drawScreen();
    request();
  };

  // which host is on screen
  const seen = new Map<Element, number>();
  const io = new win.IntersectionObserver(
    (entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting ? e.intersectionRatio || 0.001 : 0);
      const h = seen.get(heroHost) ?? 0;
      const s = seen.get(storyHost) ?? 0;
      activate(h === 0 && s === 0 ? null : h >= s ? "hero" : "story");
    },
    { threshold: [0, 0.25, 0.5, 0.75, 1] },
  );
  io.observe(heroHost);
  io.observe(storyHost);

  // the hero screen follows the sliders
  const mo = new win.MutationObserver(() => {
    if (mode === "hero") {
      drawScreen();
      request();
    }
  });
  mo.observe(heroScreen, { subtree: true, characterData: true, childList: true });

  const onPointer = (e: PointerEvent) => {
    if (mode !== "hero" || !host) return;
    const r = host.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    tiltTarget = [x * 6, -y * 4];
    request();
  };
  if (fine) win.addEventListener("pointermove", onPointer, { passive: true });

  let resizeTimer = 0;
  const onResize = () => {
    win.clearTimeout(resizeTimer);
    resizeTimer = win.setTimeout(() => {
      if (host && (host.clientWidth !== hostSize.w || host.clientHeight !== hostSize.h)) {
        fit();
        request();
      }
    }, 150);
  };
  win.addEventListener("resize", onResize, { passive: true });
  win.addEventListener("orientationchange", onResize, { passive: true });
  const onVisibility = () => {
    if (!doc.hidden) request();
  };
  doc.addEventListener("visibilitychange", onVisibility);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    doc.documentElement.classList.remove("es-site-gl3d");
    shown = false;
  };
  const onRestored = () => {
    lost = false;
    doc.documentElement.classList.add("es-site-gl3d");
    shown = true;
    tex.needsUpdate = true;
    request();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  // fonts may land after the first frame
  doc.fonts?.ready.then(() => {
    if (disposed) return;
    fonts = readFonts(doc);
    story = readStoryText(storyPhone);
    if (mode) {
      drawScreen();
      request();
    }
  });

  return {
    setStory(p: number) {
      storyP = Math.min(1, Math.max(0, p));
      if (mode !== "story") return;
      const kNext = storyKey(storyFrame(storyP));
      if (kNext !== lastKey) {
        lastKey = kNext;
        drawScreen();
      }
      request();
    },
    setHero(rotY: number, rotX: number) {
      hero = { rotY, rotX };
      if (mode === "hero") request();
    },
    dispose() {
      disposed = true;
      if (raf) win.cancelAnimationFrame(raf);
      win.clearTimeout(resizeTimer);
      io.disconnect();
      mo.disconnect();
      win.removeEventListener("pointermove", onPointer);
      win.removeEventListener("resize", onResize);
      win.removeEventListener("orientationchange", onResize);
      doc.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      doc.documentElement.classList.remove("es-site-gl3d");
      host?.classList.remove("es-site-host3d");
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      pmrem.dispose();
      room.traverse((o) => {
        const m = o as Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
      });
      renderer.dispose();
      canvas.remove();
    },
  };
}
