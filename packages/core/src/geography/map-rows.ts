/**
 * The rows a map draws once it is prepared: `Region id` written onto the rows of a map that
 * matches places, and a symbol map's points given the same rows when they share them. Pure;
 * `prepare-spec.ts` calls these for the map kind.
 */
import type { DataRow, GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { writtenColumns } from '../last-good-rows';
import type { StudioProjectV2 } from '../project-format/types';
import type { RecipeStep } from '../recipe/types';
import { mapOf, type SupportedSpec } from '../spec-kind';
import {
  keyedOnRegions,
  namesEveryRow,
  pointKeyOnlyLabels,
  pointsShareMapRows,
} from './predicates';
import { withRegionKeys } from './prepare';
import { type GeographyMatch, type GeographyRef, REGION_KEY_FIELD } from './types';

/**
 * The match settings when the project's map is keyed on `Region id` and matches its places, the
 * one case its rows get the column; undefined for anything else.
 */
export function regionKeyMatch(project: StudioProjectV2): GeographyMatch | undefined {
  return keyedOnRegions(project.spec) ? project.geography?.match : undefined;
}

/**
 * Refuses a matched map whose source or recipe already has a `Region id` column, which the
 * matched keys would overwrite.
 * @throws ProjectFormatError when the source or a step writes `Region id`.
 */
export function checkRegionKeyIsFree(
  project: StudioProjectV2,
  recipe: readonly RecipeStep[],
): void {
  const columns = new Set([
    ...project.source.flatMap(Object.keys),
    ...writtenColumns(project.source, recipe),
  ]);
  if (columns.has(REGION_KEY_FIELD))
    throw new ProjectFormatError(
      '“Region id” is the name the map gives its matched regions. Use another column name.',
    );
}

/** `rows` with each row's matched feature id when `regionKeyMatch` holds, else `rows`. */
function regionKeyedRows(project: StudioProjectV2, rows: DataRow[]): DataRow[] {
  const map = mapOf(project.spec);
  const match = regionKeyMatch(project);
  return map && match ? withRegionKeys(rows, match, map.geo) : rows;
}

/**
 * `points` drawing `rows`, without a key that only labels points once its column no longer names
 * every row (a cell edit repeated a name, or the column was hidden or deleted). Labels then fall
 * back to the point's position, and the column is free to change.
 */
function pointsOnRows(map: GeoMapSpec, points: GeoMapPointsLayer, rows: DataRow[]) {
  const label = points.key?.field;
  if (label === undefined || !pointKeyOnlyLabels(map) || namesEveryRow(rows, label))
    return { ...points, data: rows };
  const { key: _key, ...unlabelled } = points;
  return { ...unlabelled, data: rows };
}

/**
 * `spec` drawing `rows`, keyed to their regions when the map matches places. A symbol map's
 * points get the same rows, since OpenChart reads a points layer only from its own `data`; keying
 * them here, once, means the two can never differ.
 */
export function withMapRows(
  project: StudioProjectV2,
  spec: SupportedSpec,
  rows: DataRow[],
): SupportedSpec {
  const keyed = regionKeyedRows(project, rows);
  const map = mapOf(spec);
  // Whether the points drew the map's rows is read from the spec as it was, before these rows.
  if (!map?.points || !pointsShareMapRows(project.spec, project.geography))
    return { ...spec, data: keyed };
  return { ...map, data: keyed, points: pointsOnRows(map, map.points, keyed) };
}

/** A symbol map's point channels when its points draw the prepared rows, which must hold them. */
export function sharedPointChannels(
  spec: SupportedSpec,
  geography: GeographyRef | undefined,
): object | undefined {
  const points = mapOf(spec)?.points;
  if (!points || !pointsShareMapRows(spec, geography)) return undefined;
  const { data: _rows, ...channels } = points;
  return channels;
}

/**
 * The points layer to put back on a saved symbol map that carried its rows once: `prepared`'s,
 * which holds the rows; undefined when the project's points keep rows of their own.
 */
export function refilledPoints(project: StudioProjectV2, prepared: SupportedSpec) {
  return pointsShareMapRows(project.spec, project.geography) ? mapOf(prepared)?.points : undefined;
}
