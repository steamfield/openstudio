/**
 * The rows a map draws once it is prepared: `Region id` written onto the rows of a map that
 * matches places, its color scale following the rows it colors, and a symbol map's points given
 * the same rows when they share them. Pure; `prepare-spec.ts` calls these for the map kind.
 */
import type { DataRow, GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { writtenColumns } from '../last-good-rows';
import type { StudioProjectV2 } from '../project-format/types';
import type { RecipeStep } from '../recipe/types';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { readColorScale } from './color-scale';
import {
  isUnattached,
  namesEveryRow,
  pointKeyOnlyLabels,
  pointsOnRegions,
  pointsShareMapRows,
  regionKeyMatch,
  standingRows,
} from './predicates';
import { withRegionKeys } from './prepare';
import { roundedRangeSettings, rowScaleSettings } from './scale-rows';
import { withSizeDomain } from './symbol-sizes';
import { type GeographyRef, REGION_KEY_FIELD } from './types';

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
  return map && match ? withRegionKeys(rows, match, map.geo, project.geography) : rows;
}

/**
 * `points` drawing `rows`, without a key that only labels points once its column no longer names
 * every row (a cell edit repeated a name, or the column was hidden or deleted). Labels then fall
 * back to the point's position, and the column is free to change. Points draw only the rows they
 * can stand on (`standingRows`): on regions the rows that matched one, by coordinates the rows
 * whose coordinates are on the map, and none while they look swapped. The others have nowhere to
 * stand, and OpenChart would pile them at the poles or still size and color the rest by their
 * values. While the boundaries are not attached no row has a region yet, and points on regions
 * keep every row, as the map's colors do (`coloredRows`). The size domain OpenStudio keeps
 * follows the drawn rows (`withSizeDomain`).
 */
function pointsOnRows(map: GeoMapSpec, points: GeoMapPointsLayer, rows: DataRow[]) {
  const unplaced = pointsOnRegions(map) && isUnattached(map.geo.features);
  const drawn = unplaced ? rows : standingRows({ ...map, points }, rows);
  // Until the rows have regions, the size domain stays as saved, so an attached and an unattached
  // map save the same text.
  const sized = (layer: GeoMapPointsLayer) => (unplaced ? layer : withSizeDomain(layer));
  const label = points.key?.field;
  if (label === undefined || !pointKeyOnlyLabels(map) || namesEveryRow(drawn, label))
    return sized({ ...points, data: drawn });
  const { key: _key, ...unlabelled } = points;
  return sized({ ...unlabelled, data: drawn });
}

/**
 * `map` with the row-dependent parts of its color scale worked out again for its new rows, in the
 * model `previous` (the map before these rows) had: equal ranges stay equal ranges, and a scale
 * whose ends or breaks core wrote because a row with no region held a value is written again or
 * handed back to OpenChart. Custom breaks, a text measure, a map not keyed on regions and a map
 * whose boundaries are not attached (no row has a region yet) come back unchanged.
 */
function colorScaleOnRows(previous: GeoMapSpec | null, map: GeoMapSpec): GeoMapSpec {
  const color = map.encoding.color;
  const keyed = map.encoding.key?.field === REGION_KEY_FIELD;
  if (!previous || !color || !keyed || isUnattached(map.geo.features)) return map;
  const model = readColorScale(previous);
  if (!model || (model.mode === 'stepped' && model.method === 'custom')) return map;
  // Equal ranges OpenChart rounds itself (an older map's quantize) keep their type.
  const roundedByEngine =
    model.mode === 'stepped' && model.method === 'equal' && color.scale?.type !== 'threshold';
  const settings = roundedByEngine
    ? roundedRangeSettings(map, model.midpoint)
    : rowScaleSettings(map, model);
  const { domain: _domain, ...kept } = color.scale ?? {};
  const scale = { ...kept, ...settings };
  if (JSON.stringify(scale) === JSON.stringify(color.scale ?? {})) return map;
  return { ...map, encoding: { ...map.encoding, color: { ...color, scale } } };
}

/**
 * `spec` drawing `rows`, keyed to their regions when the map matches places, with its color scale
 * following the rows it colors. A symbol map's points get the same rows, since OpenChart reads a
 * points layer only from its own `data`; keying them here, once, means the two can never differ.
 */
export function withMapRows(
  project: StudioProjectV2,
  spec: SupportedSpec,
  rows: DataRow[],
): SupportedSpec {
  const keyed = regionKeyedRows(project, rows);
  const map = mapOf(spec);
  if (!map) return { ...spec, data: keyed };
  const drawn = colorScaleOnRows(mapOf(project.spec), { ...map, data: keyed });
  // Whether the points drew the map's rows is read from the spec as it was, before these rows.
  if (!map.points || !pointsShareMapRows(project.spec, project.geography)) return drawn;
  return { ...drawn, points: pointsOnRows(map, map.points, keyed) };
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
