/**
 * Which of a map's rows its region colors are scaled on. Pure. A row whose place matched no region,
 * or that the author left off the map, draws nothing, so its value must not stretch the legend or
 * fill a step: a "United States" total beside the states would turn every state the palest color.
 * The rows stay in `map.data`, where the match report, the published data and the table still
 * read them; the scale reads them through here.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { hasRegion, isUnattached } from './predicates';
import { REGION_KEY_FIELD } from './types';

/**
 * The rows `map`'s region colors are scaled on: on a map keyed on matched regions, the rows whose
 * place matched one; on any other map, every row. While the boundaries are not attached no row
 * has a region yet, so every row counts, as the saved scale was cut from them before leaving.
 */
export function coloredRows(map: GeoMapSpec): readonly DataRow[] {
  if (map.encoding.key?.field !== REGION_KEY_FIELD || isUnattached(map.geo.features))
    return map.data;
  return map.data.filter(hasRegion);
}

function finiteValues(rows: readonly DataRow[], field: string): number[] {
  return rows.flatMap((row) => {
    const value = row[field];
    return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
  });
}

/**
 * The values of `map`'s color measure that its colors are scaled on, in row order: the finite
 * numbers in `coloredRows`. Empty when the map has no color measure. The histogram, the step
 * counts and the computed breaks all read these, so they agree with what the map draws.
 */
export function colorMeasureValues(map: GeoMapSpec): number[] {
  const field = map.encoding.color?.field;
  if (field === undefined || !Array.isArray(map.data)) return [];
  return finiteValues(coloredRows(map), field);
}

/**
 * True when a row the map does not color holds a value of its measure, so OpenChart, which scales
 * on every row of `map.data`, would draw a different scale than `colorMeasureValues` gives.
 */
export function hasUncoloredValues(map: GeoMapSpec): boolean {
  const field = map.encoding.color?.field;
  if (field === undefined || !Array.isArray(map.data)) return false;
  return finiteValues(map.data, field).length !== colorMeasureValues(map).length;
}
