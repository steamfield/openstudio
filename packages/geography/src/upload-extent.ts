/**
 * Reads where a boundary file's coordinates lie, to tell longitude and latitude from a projected
 * system and to guess the projection the map draws them in, by the rule OpenChart 9.14 uses when
 * a map names none (`resolveDefaultProjection`). Pure, and iterative over coordinates.
 */
import { isObject } from './upload-shapes';
import type { ProjectionGuess } from './uploaded';

/** A box around every coordinate: west, south, east, north. */
export type Extent = [number, number, number, number];

/** The area `albersUsa` draws, as OpenChart bounds it. */
const ALBERS_USA = { west: -180.5, south: 17.5, east: -64.5, north: 72 };
/** OpenChart's tolerance past ±180 and ±90 before it treats coordinates as projected. */
const DEGREE_SLACK = 0.5;
/** A span of longitude past which OpenChart draws the whole world. */
const GLOBAL_SPAN = 200;

function grow(extent: Extent, x: unknown, y: unknown): void {
  if (typeof x !== 'number' || typeof y !== 'number') return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  extent[0] = Math.min(extent[0], x);
  extent[1] = Math.min(extent[1], y);
  extent[2] = Math.max(extent[2], x);
  extent[3] = Math.max(extent[3], y);
}

/** Pushes every position of a GeoJSON geometry into `extent`, walking a fixed number of levels. */
function growGeoJson(extent: Extent, geometry: unknown): void {
  const pending: unknown[] = [geometry];
  while (pending.length > 0) {
    const next = pending.pop();
    if (!isObject(next)) continue;
    if (Array.isArray(next.geometries)) pending.push(...next.geometries);
    if (Array.isArray(next.coordinates)) growPositions(extent, next.coordinates);
  }
}

/** Grows `extent` by positions nested in `coordinates` at any depth, without recursion. */
function growPositions(extent: Extent, coordinates: unknown[]): void {
  const pending: unknown[] = [coordinates];
  while (pending.length > 0) {
    const next = pending.pop();
    if (!Array.isArray(next)) continue;
    if (typeof next[0] === 'number') grow(extent, next[0], next[1]);
    else pending.push(...next);
  }
}

/** Grows `extent` by every arc point of a topology, decoding a quantized one. */
function growTopology(extent: Extent, topology: Record<string, unknown>): void {
  const { arcs, transform } = topology;
  if (!Array.isArray(arcs)) return;
  const scale = isObject(transform) && Array.isArray(transform.scale) ? transform.scale : undefined;
  const translate =
    isObject(transform) && Array.isArray(transform.translate) ? transform.translate : undefined;
  for (const arc of arcs) {
    if (!Array.isArray(arc)) continue;
    let x = 0;
    let y = 0;
    for (const point of arc) {
      if (!Array.isArray(point)) continue;
      if (!scale || !translate) {
        grow(extent, point[0], point[1]);
        continue;
      }
      x += Number(point[0]);
      y += Number(point[1]);
      grow(
        extent,
        x * Number(scale[0]) + Number(translate[0]),
        y * Number(scale[1]) + Number(translate[1]),
      );
    }
  }
}

/** The box around every coordinate of the (areas-only) file, or undefined when it has none. */
export function extentOf(features: Record<string, unknown>): Extent | undefined {
  const extent: Extent = [Infinity, Infinity, -Infinity, -Infinity];
  if (features.type === 'Topology') growTopology(extent, features);
  else if (Array.isArray(features.features))
    for (const feature of features.features)
      if (isObject(feature)) growGeoJson(extent, feature.geometry);
  return extent[0] === Infinity ? undefined : extent;
}

/**
 * The coordinate that shows the file is not in degrees, the farthest one out of range, or
 * undefined when every coordinate is a longitude and latitude.
 */
export function projectedSample([west, south, east, north]: Extent): number | undefined {
  const outside = [
    { value: west, out: west < -180 - DEGREE_SLACK },
    { value: east, out: east > 180 + DEGREE_SLACK },
    { value: south, out: south < -90 - DEGREE_SLACK },
    { value: north, out: north > 90 + DEGREE_SLACK },
  ].filter(({ out }) => out);
  if (outside.length === 0) return undefined;
  return outside.reduce((far, next) => (Math.abs(next.value) > Math.abs(far.value) ? next : far))
    .value;
}

/** The projection OpenChart picks for degrees spanning `extent`. */
export function projectionFor([west, south, east, north]: Extent): ProjectionGuess {
  if (east - west > GLOBAL_SPAN) return 'equalEarth';
  const inUsa =
    west >= ALBERS_USA.west &&
    south >= ALBERS_USA.south &&
    east <= ALBERS_USA.east &&
    north <= ALBERS_USA.north;
  return inUsa ? 'albersUsa' : 'conicEqualArea';
}
