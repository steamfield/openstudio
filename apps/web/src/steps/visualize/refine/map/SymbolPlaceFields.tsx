/**
 * The top of the Symbols section: "Place symbols at" (Coordinates or Region centers, through
 * `map.setSymbols`), and under it the Latitude and Longitude selects the symbols stand on, or the
 * line that says region centers follow Geography and Match. Moving to coordinates on a table whose
 * columns are not named for them shows the two selects empty, and the move runs once both are
 * chosen. Moving to region centers on a table where no column's places match half the rows is
 * refused with core's question, and a Place column select under it moves on the column chosen.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { numericCoordinates, symbolColumns } from '@openstudio/core/chart-types/symbol-map';
import { isCoordinateName } from '@openstudio/core/geography/data-checks/coordinate-checks';
import { PLACE_COLUMN_QUESTION } from '@openstudio/core/operations/map-symbols';
import { type JSX, useState } from 'react';
import { Field, Segmented, Select } from '../../../../ui';
import type { MapPress } from './match/use-map-press';
import { SymbolCoordinateFields } from './SymbolCoordinateFields';
import type { CoordinatePick } from './symbol-coordinates';
import type { SymbolReading } from './symbol-reading';

/** Props for {@link SymbolPlaceFields}. */
export interface SymbolPlaceFieldsProps {
  map: GeoMapSpec;
  reading: SymbolReading;
  mapPress: MapPress;
}

/** The control name the place presses are kept under, for their wait and refusal. */
export const PLACE_CONTROL = 'place';

const PLACE_OPTIONS = [
  { value: 'coordinates', label: 'Coordinates' },
  { value: 'regions', label: 'Region centers' },
] as const;

const REGIONS_NOTE =
  'Each symbol sits at the center of the region its row matches. The place column and the match are in Geography and Match.';
const CHOOSE_NOTE = 'Choose the columns that hold each row’s latitude and longitude.';

/** The text columns that could hold each row's place: every text column not named a coordinate. */
function placeColumnOptions(map: GeoMapSpec) {
  return symbolColumns(map)
    .filter(({ field, numeric }) => !numeric && !isCoordinateName(field))
    .map(({ field }) => ({ value: field, label: field }));
}

/** The Place control and what places the symbols. */
export function SymbolPlaceFields({ map, reading, mapPress }: SymbolPlaceFieldsProps): JSX.Element {
  const pending = mapPress.pendingFor(PLACE_CONTROL);
  const refusal = mapPress.refusalFor(PLACE_CONTROL);
  const [picked, setPicked] = useState<CoordinatePick | undefined>();
  // A half-chosen pair lasts only while the symbols still stand on regions.
  const moving = reading.place === 'regions' ? picked : undefined;
  const place = moving ? 'coordinates' : reading.place;
  const choosePlace = (next: 'coordinates' | 'regions') => {
    setPicked(undefined);
    if (next === reading.place) return;
    if (next === 'coordinates' && !numericCoordinates(symbolColumns(map))) {
      setPicked({ latitude: undefined, longitude: undefined });
      return;
    }
    void mapPress.press(PLACE_CONTROL, { name: 'map.setSymbols', input: { place: next } });
  };
  return (
    <>
      <Field label="Place symbols at" layout="stack" help={pending} error={refusal}>
        <Segmented
          label="Place symbols at"
          fullWidth
          options={PLACE_OPTIONS}
          value={place}
          isDisabled={pending !== undefined}
          onChange={choosePlace}
        />
      </Field>
      {refusal === PLACE_COLUMN_QUESTION && (
        <Field label="Place column">
          <Select
            label="Place column"
            options={placeColumnOptions(map)}
            value={null}
            placeholder="Choose a column"
            onChange={(placeColumn) =>
              void mapPress.press(PLACE_CONTROL, {
                name: 'map.setSymbols',
                input: { place: 'regions', placeColumn },
              })
            }
          />
        </Field>
      )}
      {place === 'coordinates' ? (
        <>
          {moving && <p className="type-caption text-muted">{CHOOSE_NOTE}</p>}
          <SymbolCoordinateFields
            map={map}
            pick={moving ?? { latitude: reading.latitude, longitude: reading.longitude }}
            moving={moving !== undefined}
            onPick={setPicked}
            mapPress={mapPress}
          />
        </>
      ) : (
        <p className="type-caption text-muted">{REGIONS_NOTE}</p>
      )}
    </>
  );
}
