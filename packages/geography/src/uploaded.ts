/**
 * Reads an uploaded boundary file (GeoJSON or TopoJSON) into what the upload dialog shows and the
 * upload operation stores: the areas as given, the properties that could name each region with
 * samples, and the projection the map will draw them in. Every file that cannot make a map is
 * refused with an `UploadRefusedError` whose sentence says what to change. Pure.
 *
 * The limits are in `upload-limits.ts` and the refusals in `upload-refusals.ts`, both re-exported
 * here; finding shapes, naming candidates and reading coordinates each have their own module.
 */
import type { Result } from '@openstudio/core/errors';
import {
  extentOf,
  projectedSample,
  type UploadProjection,
  uploadProjection,
} from '@openstudio/core/geography/upload-extent';
import { cut } from '@openstudio/core/geography/wording';
import { idCandidates, SAMPLE_COUNT } from './upload-candidates';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_SHAPES } from './upload-limits';
import {
  type FileStart,
  refuseUpload,
  type TopLevelKind,
  UPLOAD_REFUSALS,
  UploadRefusedError,
} from './upload-refusals';
import { type FoundShapes, findShapes, MAX_SHAPE_NESTING } from './upload-shapes';

export { MAX_UPLOAD_BYTES, MAX_UPLOAD_SHAPES } from './upload-limits';
export {
  fileSizeText,
  type NonPolygonShapes,
  type TopLevelKind,
  UPLOAD_REFUSAL_KINDS,
  UPLOAD_REFUSALS,
  type UploadRefusalKind,
  type UploadRefusalText,
  UploadRefusedError,
} from './upload-refusals';

/** How many sample values each candidate property shows. */
export const PROPERTY_SAMPLES = SAMPLE_COUNT;

/** One property that could name each region, as the "Region names are in" list shows it. */
export interface IdPropertyCandidate {
  /** The property's key as the file writes it, such as "NAME" or "GEOID"; "id" for shape ids. */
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
  /** Shapes in the set that are not areas (points, lines, no geometry), left out of the map. */
  leftOut: number;
  /** The properties that could name its regions, the likeliest first (names before codes). */
  candidates: IdPropertyCandidate[];
}

/**
 * The projection the map draws the upload in, chosen by `uploadProjection` in core from the
 * shapes' extent so they fill the map: `equalEarth` for the world, `albersUsa` only for the
 * United States with Alaska or Hawaii beside the lower 48, `mercator` for a city or county, and
 * `conicEqualArea` for a country or region. A file in projected coordinates is refused, never
 * guessed. `map.uploadGeography` chooses the same projection from the shapes it stores.
 */
export type ProjectionGuess = UploadProjection;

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
  /**
   * The parsed file, which becomes the map's `geo.features`: as given, less any shape that is
   * not an area (and, for TopoJSON, any object with no areas). Never simplified. A single
   * Feature or bare geometry is wrapped in a FeatureCollection.
   */
  features: unknown;
  /** One entry for GeoJSON; one per object holding polygons for TopoJSON, in file order. */
  sets: UploadedSet[];
  projection: ProjectionGuess;
}

/** The UTF-8 size of `text` in bytes, counted without encoding it. */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/** What a JSON value's top level is, as the not-boundaries sentence names it. */
function topLevelOf(value: unknown): TopLevelKind {
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'string') return 'text';
  if (typeof value === 'number') return 'a number';
  if (typeof value === 'boolean') return 'true or false';
  if (value === null) return 'empty';
  return 'an object';
}

/** The file name without its last extension, as the map names the set. */
function setNameOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** How many characters of a file's first line a not-JSON refusal quotes. */
const QUOTED_START = 24;

/**
 * True when `line` holds a character only a binary file (a zip, a shapefile) has: a control
 * character other than tab, or the replacement character a failed decode leaves. Such a start is
 * not quoted in a refusal.
 */
function isBinary(line: string): boolean {
  for (const character of line) {
    const code = character.charCodeAt(0);
    if ((code < 0x20 && code !== 0x09) || code === 0xfffd) return true;
  }
  return false;
}

/** How `body` starts, for the not-JSON refusal; undefined when it is not text. */
function fileStart(body: string): FileStart | undefined {
  const [line = ''] = body.trimStart().split(/\r?\n/, 1);
  if (line === '') return { kind: 'empty' };
  if (isBinary(line)) return undefined;
  return { kind: 'text', line: cut(line.trimEnd(), QUOTED_START) };
}

/**
 * The parsed JSON of `text`, a leading byte order mark dropped.
 * @throws {UploadRefusedError} `damaged` when it does not parse but starts as JSON, else
 * `not-json` with how the file starts, whatever its name says.
 */
function parsedJson(text: string, fileName: string): unknown {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  try {
    return JSON.parse(body);
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
    if (/^\s*[[{]/.test(body)) return refuseUpload('damaged', fileName);
    return refuseUpload('not-json', fileName, fileStart(body));
  }
}

/**
 * Refuses a file with no areas: by the points or lines it holds, or as empty.
 * @throws {UploadRefusedError} Always.
 */
function refuseWithoutAreas(found: FoundShapes, fileName: string): never {
  const count = (key: 'points' | 'lines') => found.sets.reduce((total, set) => total + set[key], 0);
  const points = count('points');
  const lines = count('lines');
  if (points + lines === 0) return refuseUpload('empty', fileName);
  const shapes =
    points >= lines
      ? { kind: 'points' as const, count: points }
      : { kind: 'lines' as const, count: lines };
  return refuseUpload('no-polygons', fileName, shapes);
}

/** The sets with areas, as the dialog lists them. */
function uploadedSets(found: FoundShapes): UploadedSet[] {
  return found.sets
    .filter(({ areas }) => areas.length > 0)
    .map(({ objectKey, areas, points, lines, unusable }) => ({
      ...(objectKey === undefined ? {} : { objectKey }),
      shapes: areas.length,
      leftOut: points + lines + unusable,
      candidates: idCandidates(areas),
    }));
}

/**
 * The boundaries in `text`, checked in the order of `UPLOAD_REFUSAL_KINDS`.
 * @throws {UploadRefusedError} With the first reason the file cannot make a map.
 */
function boundariesOf(text: string, fileName: string): UploadedBoundaries {
  const bytes = utf8Bytes(text);
  if (bytes > MAX_UPLOAD_BYTES) refuseUpload('too-large', fileName, bytes);
  const value = parsedJson(text, fileName);
  const found = findShapes(value);
  if (!found) return refuseUpload('not-boundaries', fileName, topLevelOf(value));
  const deepest = Math.max(...found.sets.map((set) => set.deepest));
  if (deepest > MAX_SHAPE_NESTING) refuseUpload('too-nested', fileName, deepest);
  const sets = uploadedSets(found);
  if (sets.length === 0) refuseWithoutAreas(found, fileName);
  const largest = Math.max(...sets.map(({ shapes }) => shapes));
  if (largest > MAX_UPLOAD_SHAPES) refuseUpload('too-many-shapes', fileName, largest);
  const extent = extentOf(found.features);
  const sample = extent && projectedSample(extent);
  if (sample !== undefined) refuseUpload('projected', sample);
  const named = sets.some(({ candidates }) => candidates.some(({ constant }) => !constant));
  if (!named) refuseUpload('no-region-names', largest);
  return {
    fileName,
    name: setNameOf(fileName),
    bytes,
    format: found.format,
    features: found.features,
    sets,
    projection: uploadProjection(found.features),
  };
}

/**
 * Reads an uploaded file's text into boundaries the map can use, or the refusal that says why it
 * cannot. The refusal is `{ ok: false, message, cause }` with `cause` an `UploadRefusedError`
 * carrying its kind and two lines; `message` is both lines joined. The size is checked before the
 * text is parsed, so an oversized file is never parsed. Anything else the reader throws on a file
 * is the `unreadable` refusal naming the file, with what was thrown as its `cause` for the caller
 * to log: an author's file never ends in an error the editor cannot explain.
 */
export function readUploadedBoundaries(text: string, fileName: string): Result<UploadedBoundaries> {
  try {
    return { ok: true, value: boundariesOf(text, fileName) };
  } catch (thrown) {
    const cause =
      thrown instanceof UploadRefusedError
        ? thrown
        : new UploadRefusedError('unreadable', UPLOAD_REFUSALS.unreadable(fileName), {
            cause: thrown,
          });
    return { ok: false, message: cause.message, cause };
  }
}
