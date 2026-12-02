// The animated OpenStudio mark: the four OpenChart shapes drop in and bounce into place
// exactly as they do in OpenChart's animated mark, then the page behind them fades in.
//
// The bounce is copied unchanged from openchart/site/brand/source/bouncing-mark.mjs
// (SHAPES and the constants above it), scaled to the front mark, so the two marks move
// alike; keep them in step when OpenChart's changes. It is a small ballistic simulation solved ahead of time and written
// out as CSS keyframes, so the result needs no script. Each shape falls under gravity and
// loses speed at every impact (restitution), which makes each flight an exact parabola; a
// parabola is a quadratic ease, so one keyframe per impact and apex reproduces it. Drift
// and spin lose a share at each impact too, and their starting values are solved so the
// last bounce ends on the shape's place in the mark, upright. With the animation off
// (reduced motion, or after it ends) the markup is the plain mark.
//
// build.mjs writes svg/openstudio-mark-animated*.svg from this.

/** Lengths below are in units of OpenChart's 16-unit small cut and scale with the front mark. */
const BASE = 16;
/** Gravity, units/s². Tuned so the first fall takes about a third of a second. */
const GRAVITY = 400;
/** A bounce lower than this is the shape coming to rest. */
const REST_HEIGHT = 0.08;
/** Vertical squash at the first impact; later impacts scale with their speed. */
const SQUASH = 0.2;
/** Share of drift and of spin a shape keeps through an impact. */
const DRIFT_KEPT = 0.6;
const SPIN_KEPT = 0.1;

const FALL = "cubic-bezier(.33,0,.67,.33)"; // quadratic ease-in: apex to floor
const RISE = "cubic-bezier(.33,.67,.67,1)"; // quadratic ease-out: floor to apex

/**
 * Per shape: the height it drops from, how much speed it keeps per bounce, how far to
 * the side it starts, how far it turns on the way (a multiple of the shape's symmetry,
 * so it lands upright) and when it lets go. The bottom row goes first and is nearly at
 * rest when the top row lands above it.
 */
const SHAPES = [
  { name: "arc", col: 0, row: 1, drop: 31, restitution: 0.5, drift: 9, spin: -360, delay: 0 },
  { name: "area", col: 1, row: 1, drop: 31, restitution: 0.42, drift: -5, spin: 360, delay: 0.1 },
  { name: "bar", col: 0, row: 0, drop: 22, restitution: 0.46, drift: -6, spin: 180, delay: 0.42 },
  { name: "point", col: 1, row: 0, drop: 22, restitution: 0.6, drift: 12, spin: 0, delay: 0.54 },
];

/**
 * The page behind: once the top row has landed it fades in from up and to the right,
 * easing down and to the left into place over `shift` (a share of the offset). No overshoot, so the
 * bounce stays the only motion with spring in it.
 */
const PAGE = { delay: 0.95, duration: 0.7, shift: 0.35, ease: "cubic-bezier(.22,1,.36,1)" };

const n = (v) => String(+v.toFixed(3));

/**
 * Solves one shape's flight. Returns the flights between impacts (`start`, `duration`,
 * `apex` height, the `speed` it lands with) and the total time.
 */
export function flights({ drop, restitution }) {
  const fall = Math.sqrt((2 * drop) / GRAVITY);
  const list = [{ start: 0, duration: fall, apex: drop, speed: GRAVITY * fall, first: true }];
  let speed = GRAVITY * fall * restitution;
  let t = fall;
  while (speed ** 2 / (2 * GRAVITY) > REST_HEIGHT) {
    const duration = (2 * speed) / GRAVITY;
    list.push({ start: t, duration, apex: speed ** 2 / (2 * GRAVITY), speed, first: false });
    t += duration;
    speed *= restitution;
  }
  return { list, total: t };
}

/**
 * Positions at each impact for a quantity that moves at a constant rate in flight and
 * keeps `kept` of that rate through an impact, starting at `from` and ending on 0.
 */
function decay(list, from, kept) {
  const weights = list.map((f, i) => kept ** i * f.duration);
  const sum = weights.reduce((a, b) => a + b, 0);
  let left = from;
  return [from, ...weights.map((w) => (left -= (from * w) / sum))];
}

function keyframes(name, stops) {
  const body = stops
    .map(({ at, css, ease }) => {
      const timing = ease ? `;animation-timing-function:${ease}` : "";
      return `${n(at * 100)}%{${css}${timing}}`;
    })
    .join("");
  return `@keyframes ${name}{${body}}`;
}

/** The keyframes and rules for one shape, lengths scaled by `k`. */
function motion(shape, k, id) {
  const { list, total } = flights(shape);
  const at = (t) => t / total;
  const y = [];
  for (const f of list) {
    if (f.first) {
      y.push({ at: 0, css: `translate:0 ${n(-f.apex * k)}px`, ease: FALL });
      continue;
    }
    y.push({ at: at(f.start), css: "translate:0 0", ease: RISE });
    y.push({
      at: at(f.start + f.duration / 2),
      css: `translate:0 ${n(-f.apex * k)}px`,
      ease: FALL,
    });
  }
  y.push({ at: 1, css: "translate:0 0" });

  // Squash against the floor at each impact, wider as it gets shorter.
  const squash = [{ at: 0, css: "scale:1 1" }];
  list.forEach((f, i) => {
    const next = list[i + 1];
    const amount = (SQUASH * f.speed) / list[0].speed;
    if (!next || amount < 0.02) return;
    const hit = f.start + f.duration;
    squash.push({ at: at(hit - Math.min(0.03, f.duration * 0.3)), css: "scale:1 1" });
    squash.push({ at: at(hit), css: `scale:${n(1 + amount / 2)} ${n(1 - amount)}` });
    squash.push({ at: at(hit + Math.min(0.09, next.duration * 0.4)), css: "scale:1 1" });
  });
  squash.push({ at: 1, css: "scale:1 1" });

  const xs = decay(list, shape.drift * k, DRIFT_KEPT);
  const turns = decay(list, -shape.spin, SPIN_KEPT);
  const times = [0, ...list.map((f) => at(f.start + f.duration))];
  const drift = times.map((t, i) => ({
    at: t,
    css: `translate:${n(xs[i])}px 0;rotate:${n(turns[i])}deg`,
  }));
  drift[drift.length - 1].css = "translate:0 0;rotate:0deg";

  const run = `${n(total)}s ${n(shape.delay)}s backwards`;
  return (
    keyframes(`${id}-y`, y) +
    keyframes(`${id}-s`, squash) +
    keyframes(`${id}-d`, drift) +
    `.${id}-o{animation:${id}-y ${run},${id}-s ${run} ease-out}` +
    `.${id}-i{animation:${id}-d ${run} linear}`
  );
}

/** Document order of the static mark's front shapes. */
const ORDER = ["bar", "point", "arc", "area"];

/**
 * The stylesheet that animates the mark's markup: a group `.osb-page` for the page
 * behind, and for each shape `name` a group `.osb-<name>-o` that falls and squashes about
 * the point it lands on, holding a group `.osb-<name>-i` that drifts and spins about the
 * cell's centre, all inside a root with class `osb`. The names are global, so a page
 * takes one copy.
 * @param {{cell: number, gap: number, offset: number, scale?: number}} grid `scale`
 *   multiplies every length of the bounce (drop, rebounds, drift) without changing its
 *   timing, since gravity is in the same units. By default it fits the front mark.
 */
export function bouncingMarkCss({ cell, gap, offset, scale }) {
  const k = scale ?? (cell * 2 + gap) / BASE;
  const r = cell / 2;
  let css =
    ".osb{overflow:visible}" +
    `@keyframes osb-page{0%{translate:${n(offset * PAGE.shift)}px ${n(-offset * PAGE.shift)}px;opacity:0}100%{translate:0 0;opacity:1}}` +
    `.osb-page{animation:osb-page ${PAGE.duration}s ${PAGE.ease} ${PAGE.delay}s backwards}`;
  for (const name of ORDER) {
    const shape = SHAPES.find((s) => s.name === name);
    const x = shape.col * (cell + gap);
    const y = offset + shape.row * (cell + gap);
    const id = `osb-${name}`;
    css +=
      motion(shape, k, id) +
      `.${id}-o{transform-origin:${n(x + r)}px ${n(y + cell)}px}` +
      `.${id}-i{transform-origin:${n(x + r)}px ${n(y + r)}px}`;
  }
  return `${css}@media (prefers-reduced-motion:reduce){.osb g{animation:none}}`;
}

/**
 * The animated mark as one self-contained SVG string, stylesheet included.
 * @param {string} page The page behind, already drawn (build.mjs `pageShape`).
 * @param {Record<"bar"|"point"|"arc"|"area", string>} front Each front shape, already drawn.
 * @param {{cell: number, gap: number, offset: number, size: number, title?: string}} grid
 *   The grid the shapes were drawn on; `title` names the image, and without it the SVG is
 *   hidden from assistive technology.
 */
export function bouncingMark(page, front, { title = "", size, ...grid }) {
  const body = ORDER.map(
    (name) => `<g class="osb-${name}-o"><g class="osb-${name}-i">${front[name]}</g></g>`,
  ).join("");
  const label = title ? `role="img"><title>${title}</title>` : `aria-hidden="true">`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(size)} ${n(size)}" class="osb" ${label}` +
    `<style>${bouncingMarkCss(grid)}</style><g class="osb-page">${page}</g>${body}</svg>`
  );
}

/** Seconds from load until the mark is at rest. */
export function bouncingMarkDuration() {
  return Math.max(
    PAGE.delay + PAGE.duration,
    ...SHAPES.map((s) => s.delay + flights(s).total),
  );
}
