/**
 * The latitude and longitude columns an author or agent names for a symbol map, checked against
 * the table: `map.setSymbols` and `chartType.choose` both take them, so both refuse a column the
 * same way. Also the columns a map's points stand on now.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { Coordinates, SymbolColumn } from '../chart-types/symbol-map';
import { noSuchColumn } from './map-input';
import { OperationRefusedError } from './types';

/** The columns `map`'s points stand on, when they stand on coordinates. */
export function coordinatesOf(map: GeoMapSpec): Coordinates | undefined {
  const latitude = map.points?.latitude?.field;
  const longitude = map.points?.longitude?.field;
  return latitude && longitude ? { latitude, longitude } : undefined;
}

/**
 * `pair` when both columns are in `columns`, read as numbers, and different.
 * @throws {OperationRefusedError} Naming the column that is missing, read as text, or given twice.
 */
export function checkedCoordinates(
  columns: readonly SymbolColumn[],
  pair: Coordinates,
): Coordinates {
  const fields = columns.map(({ field }) => field);
  for (const [role, field] of [
    ['latitude', pair.latitude],
    ['longitude', pair.longitude],
  ] as const) {
    const column = columns.find((candidate) => candidate.field === field);
    if (!column) throw new OperationRefusedError(noSuchColumn(field, fields));
    if (!column.numeric)
      throw new OperationRefusedError(
        `${field} is read as text, so it cannot hold the ${role}. Choose a number column.`,
      );
  }
  if (pair.latitude === pair.longitude)
    throw new OperationRefusedError(
      `${pair.latitude} cannot hold both the latitude and the longitude. Choose a different column for each.`,
    );
  return pair;
}
