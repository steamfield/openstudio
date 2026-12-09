/**
 * Why an uploaded boundary file cannot make a map: the kinds of refusal, their two-line sentences
 * filled from the file, and the typed error that carries them. Interface copy in the author's
 * words (shapes, fields, boundaries), never "feature" or "geometry".
 */
import { ImportRefusedError } from '@openstudio/core/errors';
import { counted, groupedCount, groupedValue } from '@openstudio/core/geography/wording';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_SHAPES } from './upload-limits';
import { MAX_SHAPE_NESTING } from './upload-shapes';

/** Every reason an upload is refused, in the order the reader checks them. */
export const UPLOAD_REFUSAL_KINDS = [
  'too-large',
  'not-json',
  'damaged',
  'not-boundaries',
  'too-nested',
  'empty',
  'no-polygons',
  'too-many-shapes',
  'projected',
  'no-region-names',
  'unreadable',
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
 * How a file that is not JSON starts, for its refusal: its first line of text, empty, or undefined
 * when it is not text (a zip or a shapefile), which is left unquoted.
 */
export type FileStart = { kind: 'text'; line: string } | { kind: 'empty' };

/** The sentence naming how the file starts, with a trailing space, or "" when it is not text. */
function startSentence(start: FileStart | undefined): string {
  if (start === undefined) return '';
  return start.kind === 'empty' ? 'It is empty. ' : `It starts with “${start.line}”. `;
}

/** A file size as the dialog writes it: "860 KB", "1.2 MB", "46.2 MB" (1 MB is 1,000,000 bytes). */
export function fileSizeText(bytes: number): string {
  if (bytes < 1_000_000) return `${groupedCount(Math.max(1, Math.round(bytes / 1000)))} KB`;
  const megabytes = bytes / 1_000_000;
  return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
}

/** The refusal sentences, one per kind, filled from the file. */
export const UPLOAD_REFUSALS = {
  'too-large': (fileName: string, bytes: number): UploadRefusalText => ({
    title: `${fileName} is ${fileSizeText(bytes)}. The limit is ${fileSizeText(MAX_UPLOAD_BYTES)}.`,
    detail: 'Simplify the shapes or keep fewer regions, then upload it again.',
  }),
  'not-json': (fileName: string, start?: FileStart): UploadRefusalText => ({
    title: `${fileName} is not a JSON file.`,
    detail: `${startSentence(start)}Upload GeoJSON or TopoJSON. Convert a shapefile to GeoJSON first.`,
  }),
  damaged: (fileName: string): UploadRefusalText => ({
    title: `${fileName} ends early or is damaged.`,
    detail:
      'It starts as JSON but cannot be read to the end. Export the boundaries again and upload the new file.',
  }),
  'not-boundaries': (fileName: string, topLevel: TopLevelKind): UploadRefusalText => ({
    title: `${fileName} is not GeoJSON or TopoJSON.`,
    detail: `It is JSON, but its top level is ${topLevel}, not a FeatureCollection or a Topology. Export the boundaries as GeoJSON and upload them again.`,
  }),
  'too-nested': (fileName: string, depth: number): UploadRefusalText => ({
    title: `${fileName} nests a shape ${groupedCount(depth)} collections deep.`,
    detail: `A map can draw shapes nested up to ${MAX_SHAPE_NESTING} deep. Export the boundaries again as plain polygons, for example with mapshaper, and upload them again.`,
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
    detail: `Values like ${groupedValue(Math.round(sample))} are in meters or feet. Save the file in WGS 84 (EPSG:4326), for example with mapshaper’s “-proj wgs84”, and upload it again.`,
  }),
  'no-region-names': (shapes: number): UploadRefusalText => ({
    title: 'Nothing in this file names its regions.',
    detail:
      shapes === 1
        ? 'Its shape has no name or code, so no row can match it. Add a name or code to it and upload it again.'
        : `Its ${counted(shapes, 'shape')} have no names or codes, so no row can match them. Add a name or code to each shape and upload it again.`,
  }),
  unreadable: (fileName: string): UploadRefusalText => ({
    title: `${fileName} could not be read as boundaries.`,
    detail:
      'Something in it is shaped in a way the reader does not handle. Export the boundaries again as GeoJSON, for example with mapshaper, and upload them again.',
  }),
} as const satisfies Record<UploadRefusalKind, (...args: never[]) => UploadRefusalText>;

/** A boundary file that cannot make a map, with the reason's kind and its two lines. */
export class UploadRefusedError extends ImportRefusedError {
  override name = 'UploadRefusedError';

  constructor(
    readonly kind: UploadRefusalKind,
    readonly text: UploadRefusalText,
    options?: ErrorOptions,
  ) {
    super(`${text.title} ${text.detail}`, options);
  }
}

/**
 * Throws the refusal of `kind`, its sentence filled from `details`.
 * @throws {UploadRefusedError} Always.
 */
export function refuseUpload<K extends UploadRefusalKind>(
  kind: K,
  ...details: Parameters<(typeof UPLOAD_REFUSALS)[K]>
): never {
  const sentence = UPLOAD_REFUSALS[kind] as (...args: typeof details) => UploadRefusalText;
  throw new UploadRefusedError(kind, sentence(...details));
}
