/**
 * The top of the Symbols section: "Place symbols at" (Coordinates or Region centers, through
 * `map.setSymbols`), and under it the Latitude and Longitude selects the symbols stand on, or the
 * line that says region centers follow Geography and Match. Moving to coordinates on a table whose
 * columns are not named for them shows the two selects empty, and the move runs once both are
 * chosen.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { numericCoordinates, symbolColumns } from '@openstudio/core/chart-types/symbol-map';
import { type JSX, useState } from 'react';
import { Field, Segmented } from '../../../../ui';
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
