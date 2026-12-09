/**
 * The Symbols section's color controls: One color or By column, the column, and a number
 * column's palette. One color is the theme's first color: the map has no way to give symbols a
 * color of the author's own yet (tryopendata/openchart#195), so the choice says so instead of
 * showing a picker. Choosing By column asks for the column before anything changes. A category
 * column with more values than a key can show warns that colors repeat and offers One color.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Field, Notice, PalettePicker, Segmented, Select } from '../../../../ui';
import { THEME_PALETTE } from './color-options';
import type { MapPress } from './match/use-map-press';
import {
  colorOptions,
  repeatedColors,
  type SymbolReading,
  symbolPaletteOptions,
} from './symbol-reading';

/** Props for {@link SymbolColorFields}. */
export interface SymbolColorFieldsProps {
  map: GeoMapSpec;
  reading: SymbolReading;
  mapPress: MapPress;
}

const COLOR_CONTROL = 'color';
const ONE_COLOR_NOTE = 'Every symbol takes the theme’s first color.';
/** Why a category column has no palette: the first sentence of core's refusal for one. */
const categoryNote = (field: string) =>
  `${field} is a column of categories, and a palette colors numbers. Its values take the theme’s category colors.`;
const MODE_OPTIONS = [
  { value: 'one', label: 'One color' },
  { value: 'column', label: 'By column' },
] as const;

/** The color mode, column and palette. */
export function SymbolColorFields({ map, reading, mapPress }: SymbolColorFieldsProps): JSX.Element {
  const { state } = useEditor();
  // By column with no column yet is the author's choice in progress, kept while the chart stays.
  const [choosing, setChoosing] = useState<object | undefined>();
  const project = state.history.present;
  const byColumn = reading.colorField !== undefined || choosing === project;
  const color = (input: 'one' | { field: string; palette?: string }) =>
    void mapPress.press(COLOR_CONTROL, { name: 'map.setSymbols', input: { color: input } });
  const field = reading.colorField;
  const values = repeatedColors(map, reading);
  return (
    <>
      <Field
        label="Color"
        help={byColumn ? undefined : ONE_COLOR_NOTE}
        error={mapPress.refusalFor(COLOR_CONTROL)}
      >
        <Segmented
          label="Color"
          fullWidth
          options={MODE_OPTIONS}
          value={byColumn ? 'column' : 'one'}
          onChange={(mode) => {
            if (mode === 'column') return setChoosing(project);
            setChoosing(undefined);
            if (field !== undefined) color('one');
          }}
        />
      </Field>
      {byColumn && (
        <Field
          label="Color by"
          help={field !== undefined && !reading.colorNumeric ? categoryNote(field) : undefined}
        >
          <Select
            label="Color by"
            options={colorOptions(map, reading)}
            value={field ?? null}
            placeholder="Choose a column"
            onChange={(next) => color({ field: next })}
          />
        </Field>
      )}
      {field !== undefined && values !== undefined && (
        <Notice
          tone="warning"
          title={`${field} has ${values} values, more than a key can show. Colors repeat.`}
          actions={<Button onPress={() => color('one')}>One color</Button>}
        />
      )}
      {field !== undefined && reading.colorNumeric && (
        <Field label="Palette">
          <PalettePicker
            label="Palette"
            options={symbolPaletteOptions(map)}
            value={reading.palette ?? THEME_PALETTE}
            onChange={(id) => color(id === THEME_PALETTE ? { field } : { field, palette: id })}
          />
        </Field>
      )}
    </>
  );
}
