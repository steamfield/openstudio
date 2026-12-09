/**
 * Reads an uploaded boundary file (GeoJSON or TopoJSON) into what the upload dialog shows and the
 * upload operation stores: the shapes as given, the properties that could name each region with
 * samples, and the projection the map will draw them in. Every file that cannot make a map is
 * refused with an `UploadRefusedError` whose sentence says what to change. Pure.
 */
import type { GeoMapProjection } from '@opendata-ai/openchart-core';
import { ImportRefusedError, type Result } from '@openstudio/core/errors';
import { counted, groupedCount, groupedValue } from '@openstudio/core/geography/wording';

/** The largest file the dialog reads, in bytes (10 MB, counted as a file browser counts it). */
export const MAX_UPLOAD_BYTES = 10_000_000;

/**
 * The most shapes one upload may hold. OpenChart's map layout takes about 40 ms per thousand
 * ten-point shapes (measured in Bun on an M-series laptop: 3,200 in 0.2 s, 10,000 in 0.43 s,
 * 20,000 in 0.85 s), and every edit lays the map out again, so 10,000 keeps an edit under half a
 * second before drawing. Not yet measured through `mountVisualization` in a browser.
 */
export const MAX_UPLOAD_SHAPES = 10_000;

/** How many sample values each candidate property shows. */
export const PROPERTY_SAMPLES = 3;

/** One property that could name each region, as the "Region names are in" list shows it. */
export interface IdPropertyCandidate {
  /** The property's key as the file writes it, such as "NAME" or "GEOID". */
  property: string;
  /** The first three distinct values in shape order, as text ("New England", "1"). */
  samples: string[];
  /** How many shapes have a value for it. */
  shapes: number;
  /** How many different values it takes. */
  distinct: number;
  /** The same value in every shape, so no row could tell regions apart: the dialog disables it. */
  constant: boolean;
  /** A different value in every shape, so each row matches at most one region. */
  unique: boolean;
  /** Values more than one shape shares, with how many shapes share each; empty when unique. */
  repeated: { value: string; shapes: number }[];
}

/** One set of boundaries in the file: the whole of a GeoJSON file, or one TopoJSON object. */
export interface UploadedSet {
  /** The TopoJSON object's name ("divisions"), the map's `geo.objectKey`; absent for GeoJSON. */
  objectKey?: string;
  /** How many polygon shapes the set holds. */
  shapes: number;
  /** The properties that could name its regions, the likeliest first (unique text before codes). */
  candidates: IdPropertyCandidate[];
}

/**
 * The projection the map draws the upload in, as OpenChart would infer it from the shapes'
 * longitude and latitude: `equalEarth` for a near-global span, `albersUsa` inside the area that
 * projection draws, `conicEqualArea` for any other region. A file in projected coordinates is
 * refused, never guessed.
 */
export type ProjectionGuess = Extract<
  GeoMapProjection,
  'equalEarth' | 'albersUsa' | 'conicEqualArea'
>;

/** A boundary file that can make a map. */
export interface UploadedBoundaries {
  /** The file's name as chosen, with its extension ("cb_2023_us_division_5m.geojson"). */
  fileName: string;
  /**
   * The name the map shows as "Map of" and saves as `geography.source.name`: the file name
   * without its extension ("cb_2023_us_division_5m").
   */
  name: string;
  /** The file's size in bytes, as the file row shows it ("1.2 MB"). */
  bytes: number;
  format: 'geojson' | 'topojson';
  /** The parsed file as given, which becomes the map's `geo.features`. Never simplified. */
  features: unknown;
  /** One entry for GeoJSON; one per object holding polygons for TopoJSON, in file order. */
  sets: UploadedSet[];
  projection: ProjectionGuess;
}

/** Every reason an upload is refused, in the order the reader checks them. */
export const UPLOAD_REFUSAL_KINDS = [
  'not-built',
  'too-large',
  'not-json',
  'not-boundaries',
  'empty',
  'no-polygons',
  'too-many-shapes',
  'projected',
  'no-region-names',
] as const;

/** One reason an upload is refused. */
export type UploadRefusalKind = (typeof UPLOAD_REFUSAL_KINDS)[number];

/** A refusal's two lines: the bold first sentence and what to do about it. */
export interface UploadRefusalText {
  title: string;
  detail: string;
}

/** What a file's top level was when it is JSON but not boundaries, as the sentence names it. */
export type TopLevelKind = 'a list' | 'text' | 'a number' | 'true or false' | 'empty' | 'an object';

/** What a file with no polygons holds instead. */
export interface NonPolygonShapes {
  kind: 'points' | 'lines';
  count: number;
}

/**
 * The refusal sentences, one per kind, filled from the file. Interface copy: the author's words
 * (shapes, fields, boundaries), never "feature" or "geometry".
 */
export const UPLOAD_REFUSALS = {
  'not-built': (): UploadRefusalText => ({
    title: 'Boundary files cannot be read yet.',
    detail: 'Choose one of the listed geographies for now.',
  }),
  'too-large': (fileName: string, bytes: number): UploadRefusalText => ({
    title: `${fileName} is ${fileSizeText(bytes)}. The limit is ${fileSizeText(MAX_UPLOAD_BYTES)}.`,
    detail: 'Simplify the shapes or keep fewer regions, then upload it again.',
  }),
  'not-json': (fileName: string): UploadRefusalText => ({
    title: `${fileName} is not a JSON file.`,
    detail: 'Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.',
  }),
  'not-boundaries': (fileName: string, topLevel: TopLevelKind): UploadRefusalText => ({
    title: `${fileName} is not GeoJSON or TopoJSON.`,
    detail: `It is JSON, but its top level is ${topLevel}, not a FeatureCollection or a Topology. Export the boundaries as GeoJSON and upload them again.`,
  }),
  empty: (fileName: string): UploadRefusalText => ({
    title: `${fileName} has no shapes.`,
    detail: 'Its list of shapes is empty. Export the boundaries again with their shapes.',
  }),
  'no-polygons': (fileName: string, found: NonPolygonShapes): UploadRefusalText =>
    found.kind === 'points'
      ? {
          title: `${fileName} has no areas, only points.`,
          detail: `A map’s boundaries need polygons. To draw these ${groupedCount(found.count)} points, make a Symbol map from a table with their latitude and longitude.`,
        }
      : {
          title: `${fileName} has no areas, only lines.`,
          detail: `A map’s boundaries need polygons, and its ${counted(found.count, 'shape')} are open lines. Export them as polygons and upload them again.`,
        },
  'too-many-shapes': (fileName: string, shapes: number): UploadRefusalText => ({
    title: `${fileName} has ${groupedCount(shapes)} shapes. The limit is ${groupedCount(MAX_UPLOAD_SHAPES)}.`,
    detail: 'Keep fewer regions, or merge the small ones, then upload it again.',
  }),
  projected: (sample: number): UploadRefusalText => ({
    title: 'The coordinates are not longitude and latitude.',
    detail: `Values like ${groupedValue(Math.round(sample))} look like a projected system in meters or feet. Save the file in WGS 84 (EPSG:4326) and upload it again.`,
  }),
  'no-region-names': (shapes: number): UploadRefusalText => ({
    title: 'Nothing in this file names its regions.',
    detail: `Its ${counted(shapes, 'shape')} have no names or codes, so no row can match them. Add a name or code to each shape and upload it again.`,
  }),
} as const satisfies Record<UploadRefusalKind, (...args: never[]) => UploadRefusalText>;

/** A boundary file that cannot make a map, with the reason's kind and its two lines. */
export class UploadRefusedError extends ImportRefusedError {
  override name = 'UploadRefusedError';

  constructor(
    readonly kind: UploadRefusalKind,
    readonly text: UploadRefusalText,
  ) {
    super(`${text.title} ${text.detail}`);
  }
}

/** A file size as the dialog writes it: "860 KB", "1.2 MB", "46.2 MB" (1 MB is 1,000,000 bytes). */
export function fileSizeText(bytes: number): string {
  if (bytes < 1_000_000) return `${groupedCount(Math.max(1, Math.round(bytes / 1000)))} KB`;
  const megabytes = bytes / 1_000_000;
  return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
}

/**
 * Reads an uploaded file's text into boundaries the map can use, or the refusal that says why it
 * cannot. The refusal is `{ ok: false, message, cause }` with `cause` an `UploadRefusedError`
 * carrying its kind and two lines; `message` is both lines joined.
 *
 * Not built yet: every file is refused with the `not-built` kind.
 */
export function readUploadedBoundaries(
  _text: string,
  _fileName: string,
): Result<UploadedBoundaries> {
  const refusal = new UploadRefusedError('not-built', UPLOAD_REFUSALS['not-built']());
  return { ok: false, message: refusal.message, cause: refusal };
}
