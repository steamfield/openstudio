/**
 * Shrinks the build-time map stills. OpenChart's static renderer writes every boundary vertex
 * at three decimals, about 400 KB of path data per still, though a still is only ever shown at
 * its own size. Each boundary is redrawn on the still's pixel grid: points snapped to whole
 * pixels, points that then repeat or lie on a straight run dropped, rings smaller than a
 * triangle (islands under a pixel) left out, and the rest written as moves from the last point.
 * The drawing looks the same at its size in a fifth of the text. Pure; build time only.
 */

/** A path command letter, or one coordinate. */
const TOKEN = /[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g;

type Point = readonly [x: number, y: number];

/** One ring of a path: its snapped points, and whether it closes. */
type Ring = { points: Point[]; closed: boolean };

/** Whether `middle` lies on the straight run from `start` to `end`, so it draws nothing. */
function onLine([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point): boolean {
  const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return cross === 0 && (bx - ax) * (cx - bx) >= 0 && (by - ay) * (cy - by) >= 0;
}

/** Adds `point` to `ring` unless it repeats the last point; drops a last point it makes redundant. */
function extend(ring: Ring, point: Point) {
  const last = ring.points.at(-1);
  if (last && last[0] === point[0] && last[1] === point[1]) return;
  const before = ring.points.at(-2);
  if (before && last && onLine(before, last, point)) ring.points.pop();
  ring.points.push(point);
}

/** The rings of `tokens`, an absolute M, L and Z path, on the whole-pixel grid. */
function ringsOf(tokens: string[]): Ring[] {
  const rings: Ring[] = [];
  let ring: Ring | null = null;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    if (token === 'M') {
      ring = { points: [], closed: false };
      rings.push(ring);
    } else if (token === 'Z') {
      if (ring) ring.closed = true;
      ring = null;
    } else if (token !== 'L' && ring) {
      extend(ring, [Math.round(Number(token)), Math.round(Number(tokens[index + 1]))]);
      index += 1;
    }
  }
  return rings;
}

/** `ring` as path text: a move to its first point, then each point as a step from the last. */
function ringText({ points, closed }: Ring): string {
  const [first, ...rest] = points;
  if (!first) return '';
  let [x, y] = first;
  const steps = rest.map(([nextX, nextY]) => {
    const step = `${nextX - x} ${nextY - y}`;
    [x, y] = [nextX, nextY];
    return step;
  });
  return `M${first[0]} ${first[1]}${steps.length ? `l${steps.join(' ')}` : ''}${closed ? 'z' : ''}`;
}

/** One path's `d` on the pixel grid, or `d` itself when it isn't absolute M, L and Z only. */
function compactPath(d: string): string {
  const tokens = d.match(TOKEN) ?? [];
  if (tokens.some((token) => /^[A-Za-z]$/.test(token) && !/^[MLZ]$/.test(token))) return d;
  const rings = ringsOf(tokens);
  const kept = rings.filter((ring) => !ring.closed || ring.points.length >= 3);
  // A region smaller than a pixel (DC on a phone) keeps its rings, so it still draws.
  return (kept.length > 0 ? kept : rings).map(ringText).join('');
}

/**
 * `svg` with every boundary redrawn on its pixel grid (see the module comment). A path with
 * commands other than absolute M, L and Z (curves, arcs, relative moves) is kept as it is, so
 * legend swatches and other drawings are untouched.
 */
export function compactPaths(svg: string): string {
  return svg.replace(/ d="([^"]*)"/g, (_, d: string) => ` d="${compactPath(d)}"`);
}
