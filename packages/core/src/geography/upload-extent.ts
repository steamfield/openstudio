/**
 * Reads where an uploaded boundary file's coordinates lie, to tell longitude and latitude from a
 * projected system and to choose the projection that fills the map with the file's own shapes:
 * `equalEarth` for the world, `albersUsa` only for the United States with Alaska or Hawaii beside
 * the lower 48, `mercator` for a city or a county, and `conicEqualArea` for a country or a region.
 * OpenChart fits whichever projection it is given to the shapes. Pure, and iterative over
 * coordinates.
 */
import type { GeoMapProjection } from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';

/** The projections an upload is drawn in, by name. */
type UploadProjectionName = Extract<
  GeoMapProjection,
  'equalEarth' | 'albersUsa' | 'mercator' | 'conicEqualArea'
>;

/**
 * The projection an upload is drawn in: a name, or a regional projection turned to the shapes'
 * middle longitude when they cross the 180th meridian (Fiji, Chukotka), so they are not split
 * across the two edges of the map.
 */
export type UploadProjection =
  | UploadProjectionName
  | { type: 'mercator' | 'conicEqualArea'; rotate: [number, number] };

/** A box around coordinates: west, south, east, north. */
export type Extent = [number, number, number, number];

/** The box `albersUsa` draws: Hawaii and the far Aleutians to Maine, Hawaii's south to Alaska's north. */
const ALBERS_USA = { west: -190, south: 17.5, east: -64.5, north: 72 };
/** West of this the shapes reach Alaska or Hawaii. */
const ALASKA_OR_HAWAII_EAST_OF = -140;
/** East of this the shapes reach the lower 48. */
const LOWER_48_WEST_OF = -100;
/** Tolerance past ±180 and ±90 before coordinates count as projected, as OpenChart allows. */
const DEGREE_SLACK = 0.5;
/** A span of longitude past which the shapes are drawn as the world. */
const WORLD_SPAN = 150;
/** The longest side, in degrees of latitude, of a city- or county-sized set drawn in mercator. */
const LOCAL_SPAN = 3;

/** Running bounds: plain longitudes, and longitudes counted 0 to 360 to find a wrapping box. */
interface Bounds {
  west: number;
  east: number;
  south: number;
  north: number;
  west360: number;
  east360: number;
}

function grow(bounds: Bounds, x: unknown, y: unknown): void {
  if (typeof x !== 'number' || typeof y !== 'number') return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const x360 = x < 0 ? x + 360 : x;
  bounds.west = Math.min(bounds.west, x);
  bounds.east = Math.max(bounds.east, x);
  bounds.south = Math.min(bounds.south, y);
  bounds.north = Math.max(bounds.north, y);
  bounds.west360 = Math.min(bounds.west360, x360);
  bounds.east360 = Math.max(bounds.east360, x360);
}

/** Pushes every position of a GeoJSON geometry into `bounds`, walking a fixed number of levels. */
function growGeoJson(bounds: Bounds, geometry: unknown): void {
  const pending: unknown[] = [geometry];
  while (pending.length > 0) {
    const next = pending.pop();
    if (!isPlainObject(next)) continue;
    if (Array.isArray(next.geometries)) for (const member of next.geometries) pending.push(member);
    if (Array.isArray(next.coordinates)) growPositions(bounds, next.coordinates);
  }
}

/** Grows `bounds` by positions nested in `coordinates` at any depth, without recursion. */
function growPositions(bounds: Bounds, coordinates: unknown[]): void {
  const pending: unknown[] = [coordinates];
  while (pending.length > 0) {
    const next = pending.pop();
    if (!Array.isArray(next)) continue;
    if (typeof next[0] === 'number') grow(bounds, next[0], next[1]);
    // One push per item: spreading a ring of 200,000 points overflows the call's arguments.
    else for (const item of next) pending.push(item);
  }
}

/** Grows `bounds` by every arc point of a topology, decoding a quantized one. */
function growTopology(bounds: Bounds, topology: Record<string, unknown>): void {
  const { arcs, transform } = topology;
  if (!Array.isArray(arcs)) return;
  const scale =
    isPlainObject(transform) && Array.isArray(transform.scale) ? transform.scale : undefined;
  const translate =
    isPlainObject(transform) && Array.isArray(transform.translate)
      ? transform.translate
      : undefined;
  for (const arc of arcs) {
    if (!Array.isArray(arc)) continue;
    let x = 0;
    let y = 0;
    for (const point of arc) {
      if (!Array.isArray(point)) continue;
      if (!scale || !translate) {
        grow(bounds, point[0], point[1]);
        continue;
      }
      x += Number(point[0]);
      y += Number(point[1]);
      grow(
        bounds,
        x * Number(scale[0]) + Number(translate[0]),
        y * Number(scale[1]) + Number(translate[1]),
      );
    }
  }
}

/** The running bounds of every coordinate of a GeoJSON or TopoJSON file. */
function boundsOf(features: Record<string, unknown>): Bounds | undefined {
  const bounds: Bounds = {
    west: Infinity,
    east: -Infinity,
    south: Infinity,
    north: -Infinity,
    west360: Infinity,
    east360: -Infinity,
  };
  if (features.type === 'Topology') growTopology(bounds, features);
  else if (Array.isArray(features.features))
    for (const feature of features.features)
      if (isPlainObject(feature)) growGeoJson(bounds, feature.geometry);
  return bounds.west === Infinity ? undefined : bounds;
}

/** The box around every coordinate of a GeoJSON or TopoJSON file, or undefined when it has none. */
export function extentOf(features: Record<string, unknown>): Extent | undefined {
  const bounds = boundsOf(features);
  return bounds && [bounds.west, bounds.south, bounds.east, bounds.north];
}

/**
 * The box the shapes are drawn in: as `extentOf`, or the narrower box that wraps the 180th
 * meridian (west below -180) when the shapes cross it, as the Aleutians do beside Alaska.
 */
function drawnExtentOf(features: Record<string, unknown>): Extent | undefined {
  const bounds = boundsOf(features);
  if (!bounds) return undefined;
  const { west, east, south, north, west360, east360 } = bounds;
  const inDegrees = west >= -180 - DEGREE_SLACK && east <= 180 + DEGREE_SLACK;
  const wraps = inDegrees && east360 - west360 < east - west;
  return wraps ? [west360 - 360, south, east360 - 360, north] : [west, south, east, north];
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

/** Whether the box is the United States with Alaska or Hawaii beside the lower 48. */
function isUsWithAlaskaOrHawaii([west, south, east, north]: Extent): boolean {
  const inside =
    west >= ALBERS_USA.west &&
    south >= ALBERS_USA.south &&
    east <= ALBERS_USA.east &&
    north <= ALBERS_USA.north;
  return inside && west < ALASKA_OR_HAWAII_EAST_OF && east > LOWER_48_WEST_OF;
}

/**
 * The projection that draws shapes spanning `extent` large on the map: the world in `equalEarth`,
 * the United States with Alaska or Hawaii in `albersUsa`, a city or county in `mercator` (square
 * blocks stay square and north stays up), anything else in `conicEqualArea`; turned to the
 * middle of a box that crosses the 180th meridian.
 */
function projectionFor(extent: Extent): UploadProjection {
  const [west, south, east, north] = extent;
  if (east - west > WORLD_SPAN) return 'equalEarth';
  if (isUsWithAlaskaOrHawaii(extent)) return 'albersUsa';
  const middle = ((south + north) / 2) * (Math.PI / 180);
  const longest = Math.max((east - west) * Math.cos(middle), north - south);
  const type = longest <= LOCAL_SPAN ? 'mercator' : 'conicEqualArea';
  return west < -180 ? { type, rotate: [-(west + east) / 2, 0] } : type;
}

/** The projection for an uploaded file's shapes; `equalEarth` when it has no coordinates. */
export function uploadProjection(features: unknown): UploadProjection {
  const extent = isPlainObject(features) ? drawnExtentOf(features) : undefined;
  return extent ? projectionFor(extent) : 'equalEarth';
}
