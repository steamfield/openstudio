/**
 * The Symbols section's shape and opacity: five shapes in a select and the fill opacity as a
 * whole percent from 5 to 100, each through `map.setSymbols`. Opacity commits on blur or Enter,
 * and a value typed outside 5 to 100 is brought to the nearer end, as every number field does.
 */
import type { GeoMapPointShape } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Field, NumberField, Select } from '../../../../ui';
import type { MapPress } from './match/use-map-press';
import { SHAPE_OPTIONS, type SymbolReading } from './symbol-reading';

/** Props for {@link SymbolStyleFields}. */
export interface SymbolStyleFieldsProps {
  reading: SymbolReading;
  mapPress: MapPress;
}

const SHAPE_CONTROL = 'shape';
const OPACITY_CONTROL = 'opacity';

/** Shape and Opacity. */
export function SymbolStyleFields({ reading, mapPress }: SymbolStyleFieldsProps): JSX.Element {
  return (
    <>
      <Field label="Shape" error={mapPress.refusalFor(SHAPE_CONTROL)}>
        <Select<GeoMapPointShape>
          label="Shape"
          options={SHAPE_OPTIONS}
          value={reading.shape}
          onChange={(shape) =>
            void mapPress.press(SHAPE_CONTROL, { name: 'map.setSymbols', input: { shape } })
          }
        />
      </Field>
      <Field label="Opacity" error={mapPress.refusalFor(OPACITY_CONTROL)}>
        <NumberField
          label="Opacity"
          value={reading.opacityPercent}
          unit="%"
          minValue={5}
          maxValue={100}
          step={1}
          isRequired
          onChange={(percent) => {
            if (percent === null || percent === reading.opacityPercent) return;
            void mapPress.press(OPACITY_CONTROL, {
              name: 'map.setSymbols',
              input: { opacity: percent / 100 },
            });
          }}
        />
      </Field>
    </>
  );
}
