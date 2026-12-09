/**
 * Questions about a map that the reference, index, prepare, publish and type modules all ask: is
 * it keyed on matched regions, is it a symbol map, do its points share its rows, does its point
 * key only label points, which column colors its points, and are its boundaries the saved
 * placeholder.
 * Pure. Kept apart from those modules, and free of `project-format/`, so none of them has to
 * import another to ask.
 */
import type {
  DataRow,
  EncodingChannel,
  GeoMapPointsLayer,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { placedRows } from './data-checks/coordinate-checks';
import {
  type GeographyMatch,
  type GeographyRef,
  REGION_KEY_FIELD,
  type UNATTACHED_TOPOLOGY,
} from './types';

/** The object `UNATTACHED_TOPOLOGY` holds, which marks a saved map's missing boundaries. */
const UNATTACHED_OBJECT: keyof typeof UNATTACHED_TOPOLOGY.objects = 'unattached';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when the map's points stand at the centers of the regions their rows matched. */
export function pointsOnRegions(map: GeoMapSpec): boolean {
  return map.points?.feature?.field === REGION_KEY_FIELD;
}

/**
 * The column channel that colors `points`, or undefined when they have no color or one fixed color
 * (`{ value }`, OpenChart 9.15), which reads no column and draws no color key.
 */
export function pointColorChannel(
  points: GeoMapPointsLayer | undefined,
): EncodingChannel | undefined {
  const color: unknown = points?.color;
  // A field wins over a value, as OpenChart splits the two shapes.
  return isRecord(color) && 'field' in color ? (color as unknown as EncodingChannel) : undefined;
}

/** True when a prepared row's place matched a region, so it has a `Region id` to draw at. */
export function hasRegion(row: DataRow): boolean {
  return typeof row[REGION_KEY_FIELD] === 'string';
}

/**
 * True when `spec` is a map joined to its regions on `Region id`: a choropleth keyed on it, or a
 * symbol map whose points stand on it. Only such a map gets the column written, and every place
 * that hides the column from authors and readers asks this same question.
 */
export function keyedOnRegions(spec: SupportedSpec): boolean {
  const map = mapOf(spec);
  return map !== null && (map.encoding.key?.field === REGION_KEY_FIELD || pointsOnRegions(map));
}

/**
 * The match settings that place the map's rows: the project's match while its map is keyed on
 * `Region id`, the one case its rows get the column; undefined otherwise. A symbol map placed by
 * coordinates keeps the author's match (columns, assignments, ignored places) for when its
 * symbols go back on regions, and until then nothing reads it.
 */
export function regionKeyMatch(project: {
  spec: SupportedSpec;
  geography?: GeographyRef;
}): GeographyMatch | undefined {
  return keyedOnRegions(project.spec) ? project.geography?.match : undefined;
}

/**
 * True when `spec` is a symbol map: a map with no region color whose points are placed by a
 * latitude and a longitude column, or on the regions their places matched.
 */
export function isSymbolMap(spec: SupportedSpec): boolean {
  const map = mapOf(spec);
  if (!map?.points || map.encoding.color) return false;
  if (map.points.feature) return pointsOnRegions(map);
  return map.points.latitude !== undefined && map.points.longitude !== undefined;
}

/** True when two rows hold the same cells, `Region id` aside, which prepare writes on either. */
function sameRow(a: DataRow, b: DataRow | undefined): boolean {
  if (b === undefined) return false;
  const columns = (row: DataRow) => Object.keys(row).filter((key) => key !== REGION_KEY_FIELD);
  const aColumns = columns(a);
  if (aColumns.length !== columns(b).length) return false;
  return aColumns.every(
    (column) => Object.hasOwn(b, column) && JSON.stringify(a[column]) === JSON.stringify(b[column]),
  );
}

/** True when `pointRows` and `rows` hold the same rows in the same order, `Region id` aside. */
function sameRows(pointRows: readonly DataRow[], rows: readonly DataRow[]): boolean {
  return (
    pointRows.length === rows.length &&
    pointRows.every((row, position) => sameRow(row, rows[position]))
  );
}

/**
 * The map's rows its points can stand on: those that matched a region for points on regions, those
 * with both coordinates on the map for points by coordinates (none while the coordinates look
 * swapped), every row otherwise.
 */
export function standingRows(map: GeoMapSpec, rows: DataRow[]): DataRow[] {
  if (pointsOnRegions(map)) return rows.filter(hasRegion);
  const latitude = map.points?.latitude?.field;
  const longitude = map.points?.longitude?.field;
  return latitude && longitude ? placedRows(rows, { latitude, longitude }) : rows;
}

/**
 * True when a symbol map's points draw the map's own rows, so preparing writes the same rows to
 * both and saving writes them once: every point row equals the map row at its position,
 * `Region id` aside, or every map row its points can stand on (prepare leaves the others off:
 * a row with no region or with coordinates off the map has nowhere to stand, and must not size or
 * color the rest).
 * An empty points layer beside map rows is the saved form of shared rows only
 * when the project names a `geography`: only OpenStudio's map builds write one, and it survives
 * saving and parsing, while the spec cannot carry a marker OpenChart would accept and `chartType`
 * is derived from the spec on every read. A hand-written map whose points layer is empty on
 * purpose keeps it empty, and one whose points carry rows of their own keeps those.
 */
export function pointsShareMapRows(spec: SupportedSpec, geography?: GeographyRef): boolean {
  const map = mapOf(spec);
  if (!map?.points || !isSymbolMap(map)) return false;
  const { data } = map;
  const pointRows = map.points.data;
  if (pointRows === data) return true;
  if (pointRows.length === 0) return data.length === 0 || geography !== undefined;
  // Matched rows alone also while an edit has just moved the points off regions, before prepare.
  return (
    sameRows(pointRows, data) ||
    sameRows(pointRows, data.filter(hasRegion)) ||
    sameRows(pointRows, standingRows(map, data))
  );
}

/**
 * True when a map's `points.key` only names each point for its accessible label: no point labels,
 * time, callouts or insets look points up by it. Such a key may be dropped whenever its column is
 * withheld, hidden or no longer names every row, and the points still draw the same.
 */
export function pointKeyOnlyLabels(map: GeoMapSpec): boolean {
  const points = map.points;
  if (points?.key === undefined) return false;
  return !(
    points.text ||
    points.time ||
    map.callouts?.some(({ anchor }) => anchor.kind === 'point') ||
    map.geo.insets?.some(({ pointIds }) => pointIds?.length)
  );
}

/** True when `field` holds a different, non-blank text in every one of `rows`, so it can name them. */
export function namesEveryRow(rows: readonly DataRow[], field: string): boolean {
  const names = rows.map((row) => row[field]);
  return (
    names.every((name) => typeof name === 'string' && name.trim() !== '') &&
    new Set(names).size === names.length
  );
}

/** True when `features` is the saved placeholder `UNATTACHED_TOPOLOGY` rather than real boundaries. */
export function isUnattached(features: unknown): boolean {
  return (
    isRecord(features) &&
    isRecord(features.objects) &&
    Object.hasOwn(features.objects, UNATTACHED_OBJECT)
  );
}
