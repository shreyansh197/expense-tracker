/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Icons, favicon and iOS launch images — all drawn from the mark, the month
 * as a ring (src/components/paper/MonthRing.tsx has the same geometry).
 *
 *   node scripts/gen-icons.js
 *
 * Writes public/icons/*, public/favicon.ico, public/splash/*, and bumps the
 * cache-busting version in manifest.json, sw.js and layout.tsx.
 */
const sharp = require("sharp");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const iconsDir = "public/icons";
const splashDir = "public/splash";

const INK = "#16150f";
const CARD = "#f8f6f1";
const THEME = {
  light: { paper: "#eeeae1", dots: "#6f6a5e" },
  dark: { paper: "#14130f", dots: "#8f887a" },
};

/** The home-screen icon can't change, so it is the ring at about two-thirds of a month. */
const ICON_PROGRESS = 0.68;

function pt(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** Ring in a 100-unit box; r, stroke and dot scaled like the app's MonthRing. */
function ringSvg({ p, r, stroke, dotR, ink, dots, bg }) {
  const f = (n) => n.toFixed(2);
  const ang = 360 * p;
  const [x1, y1] = pt(50, 50, r, 0);
  const [x2, y2] = pt(50, 50, r, ang);
  const solid = `<path d="M${f(x1)} ${f(y1)} A${r} ${r} 0 ${ang > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round"/>`;
  const rest = `<path d="M${f(x2)} ${f(y2)} A${r} ${r} 0 ${360 - ang > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}" fill="none" stroke="${dots}" stroke-width="${f(stroke * 0.55)}" stroke-linecap="round" stroke-dasharray="0.01 ${f(stroke * 1.9)}"/>`;
  const dot = `<circle cx="${f(x2)}" cy="${f(y2)}" r="${dotR}" fill="${ink}" stroke="${bg}" stroke-width="${f(stroke * 0.6)}"/>`;
  return rest + solid + dot;
}

/** The app icon: ink, a cream ring. rounded = transparent corners (favicons); else full-bleed (the OS masks it). */
function iconSvg(size, rounded) {
  const bg = rounded ? `<rect width="100" height="100" rx="22.4" fill="${INK}"/>` : `<rect width="100" height="100" fill="${INK}"/>`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${bg}` +
      ringSvg({ p: ICON_PROGRESS, r: 26, stroke: 7.5, dotR: 8, ink: CARD, dots: CARD, bg: INK }) +
      `</svg>`,
  );
}

/** The launch image: paper, and the month as an empty ring of dots at the centre — LaunchSplash's first frame. */
function launchSvg(w, h, scale, theme) {
  const t = THEME[theme];
  const ringPx = 150 * scale; // SPLASH_RING_PX at the device's pixel ratio
  const x = (w - ringPx) / 2;
  const y = (h - ringPx) / 2;
  const k = ringPx / 100;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${t.paper}"/>` +
      `<g transform="translate(${x} ${y}) scale(${k})"><circle cx="50" cy="50" r="38" fill="none" stroke="${t.dots}" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="0.01 10.5"/></g></svg>`,
  );
}

/** iPhones still in use: CSS size, pixel ratio. */
const DEVICES = [
  [440, 956, 3], // 16 Pro Max
  [402, 874, 3], // 16 Pro
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14, 12/13 Pro
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [375, 667, 2], // SE (2nd, 3rd), 8
];

async function gen() {
  fs.mkdirSync(splashDir, { recursive: true });

  for (const size of [48, 72, 96, 128, 144, 192, 384, 512]) {
    await sharp(iconSvg(size, true)).png().toFile(path.join(iconsDir, `icon-${size}.png`));
  }
  for (const size of [192, 512]) {
    // Full-bleed: the ring sits well inside the 80% maskable safe zone.
    await sharp(iconSvg(size, false)).png().toFile(path.join(iconsDir, `icon-maskable-${size}.png`));
  }
  await sharp(iconSvg(180, false)).png().toFile(path.join(iconsDir, "apple-touch-icon.png"));
  await sharp(iconSvg(32, true)).png().toFile(path.join(iconsDir, "favicon-32.png"));
  fs.writeFileSync(path.join(iconsDir, "icon.svg"), iconSvg(64, true));

  const faviconPng = await sharp(iconSvg(48, true)).png().toBuffer();
  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0);
  icoHeader.writeUInt16LE(1, 2);
  icoHeader.writeUInt16LE(1, 4);
  const icoDir = Buffer.alloc(16);
  icoDir.writeUInt8(48, 0);
  icoDir.writeUInt8(48, 1);
  icoDir.writeUInt16LE(1, 4);
  icoDir.writeUInt16LE(32, 6);
  icoDir.writeUInt32LE(faviconPng.length, 8);
  icoDir.writeUInt32LE(22, 12);
  fs.writeFileSync(path.join("public", "favicon.ico"), Buffer.concat([icoHeader, icoDir, faviconPng]));

  const launch = [];
  for (const [cw, ch, s] of DEVICES) {
    for (const theme of ["light", "dark"]) {
      const w = cw * s;
      const h = ch * s;
      const name = `launch-${w}x${h}-${theme}.png`;
      await sharp(launchSvg(w, h, s, theme)).png({ compressionLevel: 9, palette: true }).toFile(path.join(splashDir, name));
      launch.push({ url: `/splash/${name}`, cw, ch, s, theme });
    }
  }
  fs.writeFileSync(path.join(splashDir, "launch.json"), JSON.stringify(launch, null, 2) + "\n");

  // One version for everything drawn here, from the drawing itself.
  const iconHash = crypto.createHash("md5").update(iconSvg(512, false)).update(JSON.stringify(DEVICES)).digest("hex").slice(0, 8);
  fs.writeFileSync(path.join(iconsDir, "version.json"), JSON.stringify({ hash: iconHash }) + "\n");

  const manifestPath = path.join("public", "manifest.json");
  let manifest = fs.readFileSync(manifestPath, "utf-8");
  manifest = manifest.replace(/\?v=[0-9a-f]{8}/g, `?v=${iconHash}`);
  fs.writeFileSync(manifestPath, manifest);

  const swPath = path.join("public", "sw.js");
  fs.writeFileSync(
    swPath,
    fs.readFileSync(swPath, "utf-8").replace(/const CACHE_NAME = "[^"]+";/, `const CACHE_NAME = "expenstream-icons-${iconHash}";`),
  );

  const layoutPath = path.join("src", "app", "layout.tsx");
  fs.writeFileSync(layoutPath, fs.readFileSync(layoutPath, "utf-8").replace(/\?v=[0-9a-f]{8}/g, `?v=${iconHash}`));

  console.log("icons, favicon and", launch.length, "launch images written; version", iconHash);
}

gen().catch((e) => {
  console.error(e);
  process.exit(1);
});
