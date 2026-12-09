/**
 * The Latitude and Longitude selects of a symbol map placed by coordinates: any number column, each
 * change one `map.setSymbols` step ("Read latitude from Y"); choosing the column the other select
 * holds swaps the two ("Swap latitude and longitude"). While the author is moving symbols from
 * region centers to a table whose columns are not named for coordinates, the two selects start
 * empty and the move runs once both are chosen.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Field, Select } from '../../../../ui';
import type { MapPress } from './match/use-map-press';
import { type CoordinatePick, coordinateCall, coordinateOptions } from './symbol-coordinates';

/** Props for {@link SymbolCoordinateFields}. */
export interface SymbolCoordinateFieldsProps {
  map: GeoMapSpec;
  /** The columns shown: the map's own, or the ones chosen so far while moving to coordinates. */
  pick: CoordinatePick;
  /** True while moving from region centers, so the selects send the move once both are chosen. */
  moving: boolean;
  /** Keeps a half-chosen pair while moving. */
  onPick: (pick: CoordinatePick) => void;
  mapPress: MapPress;
}

/** The control name the coordinate presses are kept under, for their refusal. */
export const COORDINATES_CONTROL = 'coordinates';

const PLACEHOLDER = 'Choose a column';

/** Latitude and Longitude, each a select of the number columns. */
export function SymbolCoordinateFields({
  map,
  pick,
  moving,
  onPick,
  mapPress,
}: SymbolCoordinateFieldsProps): JSX.Element {
  const options = coordinateOptions(map);
  const choose = (role: keyof CoordinatePick, field: string) => {
    const call = coordinateCall(pick, role, field, moving);
    if (moving) onPick({ ...pick, [role]: field });
    if (call) void mapPress.press(COORDINATES_CONTROL, call);
  };
  const refusal = mapPress.refusalFor(COORDINATES_CONTROL);
  return (
    <>
      <Field label="Latitude">
        <Select
          label="Latitude"
          options={options}
          value={pick.latitude ?? null}
          placeholder={PLACEHOLDER}
          onChange={(field) => choose('latitude', field)}
        />
      </Field>
      <Field label="Longitude" error={refusal}>
        <Select
          label="Longitude"
          options={options}
          value={pick.longitude ?? null}
          placeholder={PLACEHOLDER}
          onChange={(field) => choose('longitude', field)}
        />
      </Field>
    </>
  );
}
