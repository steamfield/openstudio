/**
 * The top of the Symbols section: "Place symbols at" (Coordinates or Region centers, through
 * `map.setSymbols`), and under it the coordinate columns the symbols stand on, or the line that
 * says region centers follow Geography and Match.
 */
import type { JSX } from 'react';
import { Field, Segmented } from '../../../../ui';
import type { MapPress } from './match/use-map-press';
import type { SymbolReading } from './symbol-reading';

/** Props for {@link SymbolPlaceFields}. */
export interface SymbolPlaceFieldsProps {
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

/** A coordinate column the symbols stand on, named as the map reads it. */
function CoordinateRow({ label, column }: { label: string; column: string | undefined }) {
  return (
    <Field label={label}>
      <span className="type-body truncate text-ink" title={column}>
        {column ?? 'None'}
      </span>
    </Field>
  );
}

/** The Place control and what places the symbols. */
export function SymbolPlaceFields({ reading, mapPress }: SymbolPlaceFieldsProps): JSX.Element {
  const pending = mapPress.pendingFor(PLACE_CONTROL);
  const refusal = mapPress.refusalFor(PLACE_CONTROL);
  return (
    <>
      <Field label="Place symbols at" layout="stack" help={pending} error={refusal}>
        <Segmented
          label="Place symbols at"
          fullWidth
          options={PLACE_OPTIONS}
          value={reading.place}
          isDisabled={pending !== undefined}
          onChange={(place) =>
            void mapPress.press(PLACE_CONTROL, { name: 'map.setSymbols', input: { place } })
          }
        />
      </Field>
      {reading.place === 'coordinates' ? (
        <>
          <CoordinateRow label="Latitude" column={reading.latitude} />
          <CoordinateRow label="Longitude" column={reading.longitude} />
        </>
      ) : (
        <p className="type-caption text-muted">{REGIONS_NOTE}</p>
      )}
    </>
  );
}
