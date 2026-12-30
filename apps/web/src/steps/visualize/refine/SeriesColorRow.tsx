/** A named swatch and the reset for a bar with an individual color. */
import { type ChartSpec, resolveTheme } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import { paletteSwatches } from '@openstudio/core/refine/palettes';
import { useContext } from 'react';
import type { useEditor } from '../../../editor/EditorProvider';
import { Button, ColorField, Field } from '../../../ui';
import { ContrastNote } from './ContrastNote';
import { RefineRowMarkContext } from './refine-mark';

interface Props {
  chart: ChartSpec;
  name: string;
  color: string;
  exact: boolean;
  resetOnly: boolean;
  change: ReturnType<typeof useEditor>['applyInDialog'];
}

/** Edits the named color in its current mode. @throws {Error} When theme resolution fails. */
export function SeriesColorRow({ chart, name, color, exact, resetOnly, change }: Props) {
  const marked = useContext(RefineRowMarkContext) === name;
  const ref = formatRef({ kind: 'series', name });
  const label = name || 'Blank series';
  return (
    <fieldset
      aria-label={label}
      aria-current={marked ? 'true' : undefined}
      className={marked ? 'bg-panel px-2' : undefined}
    >
      <Field label={label}>
        <div className="grid gap-1">
          {!resetOnly && (
            <>
              <ColorField
                label={`${label} color`}
                value={color.toLowerCase()}
                swatches={paletteSwatches(chart, null)}
                onChange={(color) =>
                  change({
                    name: 'colors.setSeriesColor',
                    input: exact ? { ref, color, preserveOthers: true } : { ref, color },
                  })
                }
              />
              <ContrastNote
                color={color}
                background={resolveTheme(chart.theme).colors.background}
              />
            </>
          )}
          {exact && (
            <Button
              variant="text"
              aria-label={`Reset ${label} color`}
              onPress={() =>
                change({
                  name: 'colors.setSeriesColor',
                  input: { ref, color: null, preserveOthers: true },
                })
              }
            >
              Reset
            </Button>
          )}
        </div>
      </Field>
    </fieldset>
  );
}
