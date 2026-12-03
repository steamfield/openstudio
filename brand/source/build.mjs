// Builds every OpenStudio brand file from the geometry and colors below.
// Run from the repo root: `node brand/source/build.mjs`. Outputs are committed; rerun
// after changing anything here. Files the editor and the site serve are also copied
// into apps/web/public/ and apps/site/public/.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as fontkit from "fontkitten";
import sharp from "sharp";
import { bouncingMark, bouncingMarkCss } from "./bouncing-mark.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const brand = join(here, "..");
const pub = join(brand, "../apps/web/public");
const sitePub = join(brand, "../apps/site/public");
for (const dir of ["svg", "png", "webp"]) mkdirSync(join(brand, dir), { recursive: true });

// ------------------------------------------------------------------ colors
// OpenChart's mark colors, unchanged, so the two marks read as one family. The page
// behind the mark takes the ink.
export const PALETTE = {
  light: { ink: "#101010", bar: "#3d6fe0", point: "#e8a23a", arc: "#d1458f", area: "#0a9cb5" },
  dark: { ink: "#f2f2ee", bar: "#6591e1", point: "#f9be78", arc: "#d771a4", area: "#22d3ee" },
};
const mono = (c) => ({ ink: c, bar: c, point: c, arc: c, area: c });
const PAPER = "#ffffff";
const INK_2 = "#3d3d3a";

// -------------------------------------------------------------------- mark
// The OpenChart mark (four cells: bar, point, arc, area) on the front page of a stack.
// The front mark sits in the bottom-left corner; the page behind shows as an L along the
// top and right edges, `offset` up and to the right of it, `rule` thick. `cell` and `gap`
// are the front mark's cell edge and gutter. The master is 28 units (front 10 + 2 + 10,
// offset 6); the small cut is 16 (front 5 + 2 + 5, offset 4) so every edge lands on a
// whole pixel at 16px.
const MASTER = { cell: 10, gap: 2, offset: 6, rule: 2 };
const SMALL = { cell: 5, gap: 2, offset: 4, rule: 2 };
const n = (v) => String(+v.toFixed(3));
const size = ({ cell, gap, offset }) => cell * 2 + gap + offset;

/** Each part of the mark drawn on its grid, as separate elements. */
function parts({ cell, gap, offset, rule }, p, { x = 0, y = 0, scale = 1 } = {}) {
  const c = cell * scale;
  const far = (cell + gap) * scale;
  const o = offset * scale;
  const t = rule * scale;
  const s = size({ cell, gap, offset }) * scale;
  const top = y + o;
  const r = c / 2;
  return {
    page:
      `<path fill="${p.ink}" d="M${n(x + o)} ${n(y)}h${n(s - o)}v${n(t)}h${n(o - s)}z` +
      `M${n(x + s - t)} ${n(y + t)}h${n(t)}v${n(s - o - t)}h${n(-t)}z"/>`,
    bar: `<path fill="${p.bar}" d="M${n(x)} ${n(top)}h${n(c)}v${n(c)}h${n(-c)}z"/>`,
    point: `<circle fill="${p.point}" cx="${n(x + far + r)}" cy="${n(top + r)}" r="${n(r)}"/>`,
    arc: `<path fill="${p.arc}" d="M${n(x)} ${n(top + far)}a${n(c)} ${n(c)} 0 0 1 ${n(c)} ${n(c)}h${n(-c)}z"/>`,
    area: `<path fill="${p.area}" d="M${n(x + far)} ${n(top + far + c)}l${n(c)} ${n(-c)}v${n(c)}z"/>`,
  };
}
const markShapes = (grid, p, at) => {
  const d = parts(grid, p, at);
  return d.page + d.bar + d.point + d.arc + d.area;
};

// -------------------------------------------------------------------- type
// Schibsted Grotesk, the editor's chrome sans and OpenChart's wordmark face, instanced to
// static cuts so glyphs can be outlined. No kerning is applied; tracking is set per use.
const fonts = {
  bold: fontkit.create(readFileSync(join(here, "fonts/SchibstedGrotesk-700.ttf"))),
  regular: fontkit.create(readFileSync(join(here, "fonts/SchibstedGrotesk-400.ttf"))),
};

/** Outlines `text` with its baseline at (x, y). Returns the path data and advance width. */
function outline(text, { font = "bold", px, tracking = 0, x = 0, y = 0 }) {
  const face = fonts[font];
  const s = px / face.unitsPerEm;
  let pen = x;
  let d = "";
  let descent = 0;
  for (const ch of text) {
    const glyph = face.glyphForCodePoint(ch.codePointAt(0));
    d += glyph.path.scale(s, -s).translate(pen, y).toSVG();
    pen += glyph.advanceWidth * s + tracking * px;
    descent = Math.max(descent, -glyph.bbox.minY * s);
  }
  // `descent` is how far the lowest glyph (the p) drops below the baseline, so a viewBox
  // can include it.
  return { d, width: pen - tracking * px - x, capHeight: face.capHeight * s, descent };
}

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}">${body}</svg>\n`;

// ----------------------------------------------------------------- lockups
const NAME = "OpenStudio";
const WORD = { px: 26, tracking: -0.025 };

function horizontal(p) {
  const m = size(MASTER);
  const probe = outline(NAME, { ...WORD, x: m + 10 });
  const baseline = (m + probe.capHeight) / 2;
  const { d, width } = outline(NAME, { ...WORD, x: m + 10, y: baseline });
  return svg(m + 10 + width, Math.max(m, baseline + probe.descent), `${markShapes(MASTER, p)}<path fill="${p.ink}" d="${d}"/>`);
}

function stacked(p) {
  const probe = outline(NAME, WORD);
  const w = Math.ceil(probe.width);
  const m = 56;
  const { d } = outline(NAME, {
    ...WORD,
    x: (w - probe.width) / 2,
    y: m + 14 + probe.capHeight,
  });
  const mark = markShapes(MASTER, p, { x: (w - m) / 2, scale: m / size(MASTER) });
  return svg(w, m + 14 + probe.capHeight + probe.descent, `${mark}<path fill="${p.ink}" d="${d}"/>`);
}

function wordmark(p) {
  const probe = outline(NAME, WORD);
  const { d } = outline(NAME, { ...WORD, y: probe.capHeight });
  return svg(probe.width, probe.capHeight + probe.descent, `<path fill="${p.ink}" d="${d}"/>`);
}

const mark = (grid, p) => svg(size(grid), size(grid), markShapes(grid, p));

/** The mark centred on a filled square, for touch and manifest icons. */
function tile(px, p, background, share) {
  const m = px * share;
  const shapes = markShapes(MASTER, p, {
    x: (px - m) / 2,
    y: (px - m) / 2,
    scale: m / size(MASTER),
  });
  return svg(px, px, `<path fill="${background}" d="M0 0h${px}v${px}H0z"/>${shapes}`);
}

// ------------------------------------------------------------ social cards
function card(w, h) {
  const p = PALETTE.light;
  const pad = 72;
  const lock = 40 / size(MASTER);
  const name = outline(NAME, { px: 26 * lock, tracking: -0.025, x: pad + 54 });
  const word = outline(NAME, {
    px: 26 * lock,
    tracking: -0.025,
    x: pad + 54,
    y: pad + (40 + name.capHeight) / 2,
  });
  const big = h * 0.44;
  const ruleY = h - pad - 14;
  const lines = ["Charts, tables and maps", "made in your browser."];
  const headPx = 66;
  const headTop = ruleY - 150 - headPx * 1.1;
  const head = lines
    .map(
      (line, i) =>
        outline(line, { px: headPx, tracking: -0.02, x: pad, y: headTop + i * headPx * 1.1 }).d,
    )
    .join("");
  const url = outline("studio.steamfield.io", {
    font: "regular",
    px: 28,
    x: pad,
    y: ruleY - 44,
  });
  const ticks = Array.from({ length: 13 }, (_, i) => {
    const x = pad + ((w - pad * 2 - 2) * i) / 12;
    return `M${n(x)} ${ruleY + 2}h2v12h-2z`;
  }).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<path fill="${PAPER}" d="M0 0h${w}v${h}H0z"/>` +
    markShapes(MASTER, p, { x: pad, y: pad, scale: lock }) +
    `<path fill="${p.ink}" d="${word.d}${head}"/>` +
    `<path fill="${INK_2}" d="${url.d}"/>` +
    markShapes(MASTER, p, { x: w - pad - big, y: pad, scale: big / size(MASTER) }) +
    `<path fill="${p.ink}" d="M${pad} ${ruleY}h${w - pad * 2}v2h${-(w - pad * 2)}z${ticks}"/>` +
    `</svg>\n`
  );
}

// ------------------------------------------------------------------ output
const write = (path, text) => writeFileSync(join(brand, path), text);
const variants = {
  "": PALETTE.light,
  "-dark": PALETTE.dark,
  "-black": mono("#101010"),
  "-white": mono("#ffffff"),
};

const files = {};
for (const [suffix, p] of Object.entries(variants)) {
  files[`openstudio-mark${suffix}`] = mark(MASTER, p);
  files[`openstudio-horizontal${suffix}`] = horizontal(p);
}
for (const suffix of ["", "-dark"]) {
  files[`openstudio-mark-small${suffix}`] = mark(SMALL, variants[suffix]);
  files[`openstudio-stacked${suffix}`] = stacked(variants[suffix]);
}
// The mark bouncing into place (bouncing-mark.mjs), on the master grid.
for (const suffix of ["", "-dark"]) {
  const { page, ...front } = parts(MASTER, variants[suffix]);
  files[`openstudio-mark-animated${suffix}`] =
    `${bouncingMark(page, front, { ...MASTER, size: size(MASTER), title: NAME })}\n`;
}
// The editor's top bar draws the small cut's shapes (apps/web/src/shared/Brand.tsx) and
// takes the motion from this stylesheet. The mark sits 16px below the top of the page,
// so its shapes need 25px (top row) and 32px (bottom row) of drop to start above it;
// TOP_BAR_SCALE stretches the bounce's lengths to clear that with a little room. Its
// timing is unchanged.
const TOP_BAR_SCALE = 1.25;
// The site's header draws the same cut (apps/site/src/layouts/BrandMarkAnimated.astro).
for (const app of ["web", "site"]) {
  writeFileSync(
    join(brand, `../apps/${app}/src/styles/brand-mark-motion.css`),
    `/* The top bar mark's bounce. Generated by brand/source/build.mjs; edit bouncing-mark.mjs. */\n${bouncingMarkCss({ ...SMALL, scale: TOP_BAR_SCALE })}\n`,
  );
}
files["openstudio-wordmark"] = wordmark(PALETTE.light);
files["openstudio-wordmark-white"] = wordmark(mono("#ffffff"));
for (const [name, text] of Object.entries(files)) write(`svg/${name}.svg`, text);

// The tab icon: the small cut, switching to the dark hues with the system theme.
const l = PALETTE.light;
const d = PALETTE.dark;
const cls = { ink: "i", bar: "b", point: "p", arc: "r", area: "a" };
const tab = parts(SMALL, cls);
const classed = Object.values(tab)
  .join("")
  .replace(/fill="(\w)"/g, 'class="$1"');
const rules = (p) => Object.entries(cls).map(([k, c]) => `.${c}{fill:${p[k]}}`).join("");
write(
  "favicon.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><title>${NAME}</title>` +
    `<style>${rules(l)}@media (prefers-color-scheme:dark){${rules(d)}}</style>${classed}</svg>\n`,
);

/** Rasterizes an SVG string at `width` pixels, sampling the vector at that size. */
function raster(text, width) {
  const viewBoxWidth = Number(/viewBox="0 0 ([\d.]+)/.exec(text)[1]);
  return sharp(Buffer.from(text), { density: (72 * width) / viewBoxWidth }).resize({ width });
}

async function both(name, text, width) {
  await raster(text, width)
    .png()
    .toFile(join(brand, `png/${name}.png`));
  await raster(text, width)
    .webp({ lossless: true })
    .toFile(join(brand, `webp/${name}.webp`));
}

for (const suffix of ["", "-dark"]) {
  for (const px of [512, 1024])
    await both(`openstudio-mark${suffix}-${px}`, files[`openstudio-mark${suffix}`], px);
  await both(`openstudio-horizontal${suffix}-1200`, files[`openstudio-horizontal${suffix}`], 1200);
  await both(`openstudio-stacked${suffix}-800`, files[`openstudio-stacked${suffix}`], 800);
}

await raster(tile(180, PALETTE.light, PAPER, 0.62), 180)
  .png()
  .toFile(join(brand, "apple-touch-icon.png"));
// Manifest icons keep the mark inside the maskable safe zone (the middle 80%).
for (const px of [192, 512])
  await raster(tile(px, PALETTE.light, PAPER, 0.56), px)
    .png()
    .toFile(join(brand, `png/icon-${px}.png`));

await sharp(Buffer.from(card(1200, 630)))
  .png()
  .toFile(join(brand, "og-image.png"));
await sharp(Buffer.from(card(1200, 630)), { density: 144 })
  .png()
  .toFile(join(brand, "png/openstudio-og-2400x1260.png"));
await sharp(Buffer.from(card(1280, 640)))
  .png()
  .toFile(join(brand, "png/openstudio-social-1280x640.png"));

// favicon.ico: PNG-encoded entries at 16 and 32 (small cut) and 48 (master).
const entries = await Promise.all(
  [
    [16, files["openstudio-mark-small"]],
    [32, files["openstudio-mark-small"]],
    [48, files["openstudio-mark"]],
  ].map(async ([px, text]) => ({ px, data: await raster(text, px).png().toBuffer() })),
);
const header = Buffer.alloc(6 + entries.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
let offset = header.length;
entries.forEach(({ px, data }, i) => {
  const at = 6 + i * 16;
  header.writeUInt8(px, at);
  header.writeUInt8(px, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(join(brand, "favicon.ico"), Buffer.concat([header, ...entries.map((e) => e.data)]));

// What the editor serves.
for (const file of ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "og-image.png"]) {
  copyFileSync(join(brand, file), join(pub, file));
}
// What the site serves: the same icons, the manifest icons and the horizontal logos.
for (const file of ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "og-image.png"]) {
  copyFileSync(join(brand, file), join(sitePub, file));
}
for (const file of ["icon-192.png", "icon-512.png"]) {
  copyFileSync(join(brand, "png", file), join(sitePub, file));
}
