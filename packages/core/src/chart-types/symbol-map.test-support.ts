/** Helpers and fixtures shared by the symbol map chart type tests beside it. */

/**
 * The symbol map chart type (RFC 08): its registry entry, `fits`, what
 * `chartType.choose` builds from a table and a loaded geography, how a map's type is derived, how
 * a region-placed map's `Region id` column stays out of everything an author or reader sees, and
 * the `map.setSymbols` operation. Operations run through the real `applyOperation`. Core may not
 * import `@openstudio/geography`, so the loaded sets are the small hand-written ones in
 * `test/fixtures/map-geographies.ts`. This file reads like `maps.test-support.ts`, its choropleth sibling.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import {
  applied,
  CITY_DETAILS,
  lazy,
  mapWithoutFeatures,
  pastedWithTextColumn,
  run,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { REGION_KEY_FIELD } from '../geography/types';
import { mapOf } from '../spec-kind';

/** The rows of `rows` with each row's matched region id, in order. */
export function keyed(rows: DataRow[], keys: (string | null)[]): DataRow[] {
  return rows.map((row, index) => ({ ...row, [REGION_KEY_FIELD]: keys[index] }));
}

/** The points layer of a project's map, which every symbol map has. */
export function pointsOf(project: Parameters<typeof mapWithoutFeatures>[0]) {
  const { points } = mapWithoutFeatures(project);
  if (!points) throw new Error('Expected a points layer');
  return points;
}

export const details = pastedWithTextColumn(CITY_DETAILS, 'Population');

export const coordinateMap = lazy(() => symbolMapOf(details));

export const regionMap = lazy(
  () => applied(run(coordinateMap(), 'map.setSymbols', { place: 'regions' })).project,
);

export const refused = (message: string) => ({ ok: false, reason: 'refused', message });

/** The points layer of a project's map. */
export function pointsOfEdit(project: ReturnType<typeof coordinateMap>) {
  const points = mapOf(project.spec)?.points;
  if (!points) throw new Error('Expected a points layer');
  return points;
}
