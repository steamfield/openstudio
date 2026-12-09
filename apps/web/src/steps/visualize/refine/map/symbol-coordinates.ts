/**
 * What the Latitude and Longitude selects offer and send: the number columns of the map, and the
 * one `map.setSymbols` call a choice makes. Pure, so a choice's call can be read without a
 * browser.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { symbolColumns } from '@openstudio/core/chart-types/symbol-map';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { SelectOption } from '../../../../ui';
import { fieldOptions } from '../../../field-options';

/** The columns the two selects show; either is undefined until chosen. */
export interface CoordinatePick {
  latitude: string | undefined;
  longitude: string | undefined;
}

/** The number columns a symbol can be placed by. */
export function coordinateOptions(map: GeoMapSpec): SelectOption<string>[] {
  const names = symbolColumns(map)
    .filter(({ numeric }) => numeric)
    .map(({ field }) => field);
  return fieldOptions(map.data, map.fields, names);
}

/**
 * The call choosing `field` for `role` makes: the other select's column swaps the two; while
 * moving from region centers, the move once both are chosen, and undefined until then; else that
 * one column.
 */
export function coordinateCall(
  pick: CoordinatePick,
  role: keyof CoordinatePick,
  field: string,
  moving: boolean,
): OperationCall | undefined {
  const other = role === 'latitude' ? 'longitude' : 'latitude';
  const next = { ...pick, [role]: field };
  if (moving) {
    if (next.latitude === undefined || next.longitude === undefined) return undefined;
    return {
      name: 'map.setSymbols',
      input: { place: 'coordinates', latitude: next.latitude, longitude: next.longitude },
    };
  }
  if (field === pick[role]) return undefined;
  const input =
    field === pick[other] && pick[role] !== undefined
      ? { [role]: field, [other]: pick[role] }
      : { [role]: field };
  return { name: 'map.setSymbols', input };
}
