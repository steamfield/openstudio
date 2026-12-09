/**
 * The Symbols section's size controls: "Size by" (One size or a number column) and, for sized
 * symbols, the radius range as two number fields, Smallest and Largest, that commit on blur or
 * Enter, never per keystroke, with a caption saying whether areas are proportional to values. A
 * range `map.setSymbols` refused stays as typed beside core's sentence until the author fixes it
 * or the chart changes. Going from One size back to a column restores the range
 * the author last had, from the undo history.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type SymbolSizing, symbolSizing } from '@openstudio/core/geography/symbol-sizes';
import type { JSX } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Field, NumberField, Select } from '../../../../ui';
import { fromOption, toOption, withNone } from '../../../field-options';
import { lastRadius } from './last-radius';
import type { MapPress } from './match/use-map-press';
import { type SymbolReading, sizeOptions } from './symbol-reading';
import { useHeldUntilChange } from './use-held-until-change';

/** Props for {@link SymbolSizeFields}. */
export interface SymbolSizeFieldsProps {
  map: GeoMapSpec;
  reading: SymbolReading;
  mapPress: MapPress;
}

const SIZE_CONTROL = 'size';
const RADIUS_CONTROL = 'radius';
/** The radii `map.setSymbols` accepts, so a typed value past them comes to the nearer end. */
const SMALLEST_LIMITS = { minValue: 0, maxValue: 59 } as const;
const LARGEST_LIMITS = { minValue: 1, maxValue: 60 } as const;
/** What the radius range does to the symbols' areas, by how the map sizes them. */
const SIZING_CAPTIONS: Record<SymbolSizing, string> = {
  proportional: 'With the smallest at 0, twice the value draws twice the area.',
  floored:
    'A smallest radius above 0 keeps small values visible, and areas are no longer proportional.',
  signed: 'Sizes run from the smallest value to the largest.',
  earlier:
    'Sizes run from the smallest value to the largest. Set the smallest to 0 to draw twice the value as twice the area.',
};

/** The radius range fields, holding a refused range as typed. */
function RadiusFields({ map, reading, mapPress }: SymbolSizeFieldsProps) {
  const { state } = useEditor();
  const draft = useHeldUntilChange<readonly [number, number]>();
  const shown = draft.value ?? reading.radius;
  const commit = async (end: 0 | 1, value: number | null) => {
    if (value === null || value === shown[end]) return;
    const range: [number, number] = end === 0 ? [value, shown[1]] : [shown[0], value];
    const project = state.history.present;
    const outcome = await mapPress.press(RADIUS_CONTROL, {
      name: 'map.setSymbols',
      input: { radius: range },
    });
    draft.hold(outcome.status === 'refused' ? range : undefined, project);
  };
  return (
    <Field
      label="Radius"
      help={SIZING_CAPTIONS[symbolSizing(map.points) ?? 'proportional']}
      error={mapPress.refusalFor(RADIUS_CONTROL)}
    >
      <NumberField
        label="Smallest"
        value={shown[0]}
        unit="px"
        {...SMALLEST_LIMITS}
        isRequired
        onChange={(value) => void commit(0, value)}
      />
      <span className="type-label shrink-0 text-muted">to</span>
      <NumberField
        label="Largest"
        value={shown[1]}
        unit="px"
        {...LARGEST_LIMITS}
        isRequired
        onChange={(value) => void commit(1, value)}
      />
    </Field>
  );
}

/** Size by, and the radius range while the symbols are sized by a column. */
export function SymbolSizeFields({ map, reading, mapPress }: SymbolSizeFieldsProps): JSX.Element {
  const { state } = useEditor();
  const sizeBy = (value: string) => {
    const sizeField = fromOption(value) ?? null;
    // From One size to a column, the author's last radius range comes back in the same step.
    const radius =
      sizeField !== null && reading.sizeField === undefined ? lastRadius(state.history) : undefined;
    void mapPress.press(SIZE_CONTROL, {
      name: 'map.setSymbols',
      input: { sizeField, ...(radius ? { radius } : {}) },
    });
  };
  return (
    <>
      <Field label="Size by" error={mapPress.refusalFor(SIZE_CONTROL)}>
        <Select
          label="Size by"
          options={withNone(sizeOptions(map, reading), 'One size')}
          value={toOption(reading.sizeField)}
          onChange={sizeBy}
        />
      </Field>
      {reading.sizeField !== undefined && (
        <RadiusFields map={map} reading={reading} mapPress={mapPress} />
      )}
    </>
  );
}
