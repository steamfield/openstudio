/** Single-hue palette choices for quantitative bar colors. */
import { type ChartSpec, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import { paletteOf } from '@openstudio/core/refine/color-controls';
import { PALETTES, paletteSwatches } from '@openstudio/core/refine/palettes';
import type { useEditor } from '../../../editor/EditorProvider';
import { Field, PalettePicker } from '../../../ui';

/** Edits the sequential palette through the value-color operation. @throws Error When a palette cannot be resolved. */
export function ValueColors({
  chart,
  change,
}: {
  chart: ChartSpec;
  change: ReturnType<typeof useEditor>['applyInDialog'];
}) {
  const options = PALETTES.flatMap(({ scheme, name }) =>
    scheme !== null && Object.hasOwn(SEQUENTIAL_PALETTES, scheme)
      ? [{ id: scheme, name, colors: paletteSwatches(chart, scheme) }]
      : [],
  );
  return (
    <Field label="Value palette">
      <PalettePicker
        label="Value palette"
        options={options}
        value={paletteOf(chart) ?? 'blue'}
        onChange={(scheme) => change({ name: 'colors.setByValue', input: { scheme } })}
      />
    </Field>
  );
}
