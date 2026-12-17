/** Color modes and palette controls admitted by the chart's type. */
import { type ChartSpec, resolveTheme } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import { deriveChartType, markOf } from '@openstudio/core/chart-type';
import { seriesField } from '@openstudio/core/chart-types/shape';
import { encodingRows } from '@openstudio/core/composition';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { colorModeOf, highlightOf, paletteOf } from '@openstudio/core/refine/color-controls';
import { PALETTES, paletteName, paletteSwatches } from '@openstudio/core/refine/palettes';
import { MAX_SERIES_ROWS } from '@openstudio/core/refine/readers';
import {
  categoryField,
  seriesColors,
  seriesNames,
  singleColorOf,
} from '@openstudio/core/series-style';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { markTargetOf } from '../../../editor/state/selected-mark';
import { ColorField, Field, PalettePicker, Section } from '../../../ui';
import { ContrastNote } from './ContrastNote';
import { ColorModeControls } from './HighlightRows';
import { MarkActions } from './MarkActions';
import { RefineRowMarkContext } from './refine-mark';
import { ValueColors } from './ValueColors';

/** Color section inputs. @throws Never. */
export interface ColorsSectionProps {
  chart: ChartSpec;
  operations: readonly OperationName[];
}

function useSeriesColors(chart: ChartSpec, readSingle: boolean) {
  const palette = useMemo(() => {
    try {
      return { colors: seriesColors(chart), single: readSingle ? singleColorOf(chart) : undefined };
    } catch (cause) {
      return { cause };
    }
  }, [chart, readSingle]);
  useEffect(() => {
    // Leave the compile message to the preview and retain its cause in the console.
    if ('cause' in palette)
      console.error('Refine could not read the color swatches.', palette.cause);
  }, [palette]);
  return palette;
}

function colorSummary(chart: ChartSpec, count: number): string {
  const mode = colorModeOf(chart);
  const highlighted = highlightOf(chart);
  if (mode === 'highlight')
    return highlighted.length === 1
      ? `${highlighted[0]} highlighted`
      : `${highlighted.length} highlighted`;
  if (mode === 'single') return 'One color';
  if (mode === 'category') return `${count} categories`;
  if (mode === 'value') return `By value, ${paletteName(paletteOf(chart))} palette`;
  const color = chart.encoding.color;
  if (color && 'field' in color && color.scale?.range) return 'Series, custom colors';
  const scheme = paletteOf(chart);
  return `Series, ${scheme === null ? 'theme' : paletteName(scheme)} palette`;
}

/** Shows color controls with operation refusals inline. @throws Error When theme resolution fails. */
export function ColorsSection({ chart, operations }: ColorsSectionProps) {
  const { applyInDialog, applyAll, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{ project: StudioProject; message: string } | null>(null);
  if (error && error.project !== project) setError(null);
  const bar = ['bar', 'column', 'split-bars'].includes(deriveChartType(chart));
  const field = bar ? categoryField(chart) : undefined;
  const names = field
    ? [...new Set(encodingRows(chart).map((row) => String(row[field] ?? '')))]
    : seriesNames(chart, encodingRows(chart));
  const mode = colorModeOf(chart);
  const canUseSingle =
    operations.includes('colors.setSingleColor') &&
    !seriesField(chart) &&
    markOf(chart) !== 'arc' &&
    mode !== 'highlight' &&
    mode !== 'value' &&
    (mode === 'single' || names.length <= MAX_SERIES_ROWS);
  const { colors, single } = useSeriesColors(chart, canUseSingle);
  const target = state.selectedMark && markTargetOf(chart, state.selectedMark);
  const change: typeof applyInDialog = (call) => {
    const outcome = applyInDialog(call);
    setError(outcome.ok ? null : { project, message: outcome.message });
    return outcome;
  };
  const highlight = (values: string[]) => {
    if (mode !== 'value') {
      change({ name: 'colors.setHighlight', input: { values } });
      return;
    }
    applyAll(
      [
        { name: 'colors.setByValue', input: { scheme: null } },
        { name: 'colors.setHighlight', input: { values } },
      ],
      `Highlight ${values[0]}`,
      (message) => setError({ project, message }),
    );
  };
  return (
    <Section title="Colors" meta={colorSummary(chart, names.length)}>
      {target && (
        <MarkActions
          key={JSON.stringify([target.field, target.category])}
          chart={chart}
          target={target}
          operations={operations}
          onHighlight={highlight}
        />
      )}
      <ColorModeControls
        chart={chart}
        preferred={target?.category}
        operations={operations}
        names={names}
        colors={colors}
        bar={bar}
        change={change}
        onChange={highlight}
      >
        {mode === 'value' ? (
          operations.includes('colors.setByValue') && <ValueColors chart={chart} change={change} />
        ) : (
          <ColorRows {...{ chart, operations, names, colors, single, bar, mode, change }} />
        )}
      </ColorModeControls>
      {mode !== 'value' && names.length > 12 && (
        <p className="type-caption text-muted">
          Colors repeat after 12. Consider highlighting a few.
        </p>
      )}
      {mode !== 'value' && names.length > MAX_SERIES_ROWS && (
        <p className="type-caption text-muted">
          Rows for single colors stop at {MAX_SERIES_ROWS} series; this chart has {names.length}{' '}
          {bar ? 'categories' : 'series'}.
        </p>
      )}
      {error && (
        <p role="alert" className="type-caption text-danger">
          {error.message}
        </p>
      )}
    </Section>
  );
}

type ControlsProps = ColorsSectionProps & {
  names: string[];
  colors: Map<string, string> | undefined;
  single: string | undefined;
  bar: boolean;
  mode: ReturnType<typeof colorModeOf>;
  change: ReturnType<typeof useEditor>['applyInDialog'];
};

function ColorRows({ chart, operations, names, colors, single, bar, mode, change }: ControlsProps) {
  const marked = useContext(RefineRowMarkContext);
  const swatches = paletteSwatches(chart, null);
  const hasSeries = Boolean(seriesField(chart)) || markOf(chart) === 'arc';
  return (
    <>
      {(mode === 'category' || hasSeries) && operations.includes('colors.setPalette') && (
        <PaletteRow chart={chart} change={change} />
      )}
      {!hasSeries &&
        (mode === 'single' || names.length <= MAX_SERIES_ROWS) &&
        operations.includes('colors.setSingleColor') &&
        (single ? (
          <Field label={bar ? 'Bar color' : 'Chart color'}>
            <div className="grid gap-1">
              <ColorField
                label={bar ? 'Bar color' : 'Chart color'}
                value={single}
                swatches={swatches}
                onChange={(color) => change({ name: 'colors.setSingleColor', input: { color } })}
              />
              <ContrastNote
                color={single}
                background={resolveTheme(chart.theme).colors.background}
              />
            </div>
          </Field>
        ) : (
          <output className="type-caption text-muted">The chart color could not be read.</output>
        ))}
      {names.length <= MAX_SERIES_ROWS &&
        operations.includes('colors.setSeriesColor') &&
        names.map((name) => {
          const color = colors?.get(name);
          return color ? (
            <fieldset
              key={name}
              aria-label={name || 'Blank series'}
              aria-current={marked === name ? 'true' : undefined}
              className={marked === name ? 'bg-panel px-2' : undefined}
            >
              <Field label={name || 'Blank series'}>
                <div className="grid gap-1">
                  <ColorField
                    label={name ? `${name} color` : 'Blank series color'}
                    value={color.toLowerCase()}
                    swatches={swatches}
                    onChange={(color) =>
                      change({
                        name: 'colors.setSeriesColor',
                        input: { ref: formatRef({ kind: 'series', name }), color },
                      })
                    }
                  />
                  <ContrastNote
                    color={color}
                    background={resolveTheme(chart.theme).colors.background}
                  />
                </div>
              </Field>
            </fieldset>
          ) : null;
        })}
    </>
  );
}

function PaletteRow({ chart, change }: Pick<ControlsProps, 'chart' | 'change'>) {
  const palettes = PALETTES.map(({ scheme, name }) => ({
    id: scheme ?? 'theme',
    name,
    colors: paletteSwatches(chart, scheme),
  }));
  const color = chart.encoding.color;
  const range = color && 'field' in color ? color.scale?.range : undefined;
  const matching = palettes.find(
    ({ colors }) =>
      range?.length === colors.length &&
      colors.every((color, index) => color.toLowerCase() === String(range[index]).toLowerCase()),
  );
  const custom = range && !matching;
  const options = custom
    ? [
        {
          id: 'custom',
          name: 'Custom colors',
          colors: range.filter((color): color is string => typeof color === 'string'),
        },
        ...palettes,
      ]
    : palettes;
  return (
    <Field label="Palette">
      <PalettePicker
        label="Palette"
        options={options}
        value={custom ? 'custom' : (matching?.id ?? paletteOf(chart) ?? 'theme')}
        onChange={(id) => {
          if (id !== 'custom')
            change({ name: 'colors.setPalette', input: { scheme: id === 'theme' ? null : id } });
        }}
      />
    </Field>
  );
}
