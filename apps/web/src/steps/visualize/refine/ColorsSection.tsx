/** Color modes and palette controls admitted by the chart's type. */
import { type ChartSpec, resolveTheme } from '@opendata-ai/openchart-core';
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
import { useEffect, useMemo, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { markTargetOf } from '../../../editor/state/selected-mark';
import { ColorField, Field, PalettePicker, Section } from '../../../ui';
import { ContrastNote } from './ContrastNote';
import { ColorModeControls } from './HighlightRows';
import { MarkActions } from './MarkActions';
import { SeriesColorRow } from './SeriesColorRow';
import { ValueColors } from './ValueColors';

/** Color section inputs. @throws Never. */
export interface ColorsSectionProps {
  chart: ChartSpec;
  operations: readonly OperationName[];
}

function useSeriesColors(chart: ChartSpec, readSingle: boolean) {
  const palette = useMemo(() => {
    let colors: Map<string, string> | undefined;
    try {
      colors = seriesColors(chart);
      return { colors, single: readSingle ? singleColorOf(chart) : undefined };
    } catch (cause) {
      // Saved colors can still be reset when no mark supplies the base color.
      return { colors, cause };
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
  if (mode === 'exact') return 'Individual colors';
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
    (mode === 'single' || mode === 'exact' || names.length <= MAX_SERIES_ROWS);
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
    const saved = project.refineSettings?.colors;
    const color = saved?.field === field ? saved?.color : undefined;
    const highlighted = color && 'field' in color && color.highlight?.length;
    const stop = { name: 'colors.setByValue', input: { scheme: null } } as const;
    if (Boolean(highlighted) === Boolean(values.length)) {
      change(stop);
      return;
    }
    applyAll(
      [
        stop,
        !values.length && color && 'field' in color && !color.scale
          ? { name: 'colors.setField', input: { field: '' } }
          : { name: 'colors.setHighlight', input: { values } },
      ],
      values.length ? `Highlight ${values[0]}` : 'Stop coloring by value',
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
      {mode !== 'value' && mode !== 'exact' && names.length > 12 && (
        <p className="type-caption text-muted">
          Colors repeat after 12. Consider highlighting a few.
        </p>
      )}
      {mode !== 'value' && mode !== 'exact' && names.length > MAX_SERIES_ROWS && (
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
  const rows = mode === 'exact' && colors ? [...colors.keys()] : names;
  const available = mode === 'exact' ? new Set(names) : null;
  const swatches = paletteSwatches(chart, null);
  const hasSeries = Boolean(seriesField(chart)) || markOf(chart) === 'arc';
  return (
    <>
      {(mode === 'category' || mode === 'exact' || hasSeries) &&
        operations.includes('colors.setPalette') && (
          <PaletteRow chart={chart} change={change} colors={colors} />
        )}
      {!hasSeries &&
        (mode === 'single' || mode === 'exact' || names.length <= MAX_SERIES_ROWS) &&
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
      {(mode === 'exact' || rows.length <= MAX_SERIES_ROWS) &&
        operations.includes('colors.setSeriesColor') &&
        rows.map((name) => {
          const color = colors?.get(name);
          return color ? (
            <SeriesColorRow
              key={name}
              name={name}
              color={color}
              chart={chart}
              exact={mode === 'exact'}
              resetOnly={available !== null && !available.has(name)}
              change={change}
            />
          ) : null;
        })}
    </>
  );
}

function PaletteRow({ chart, change, colors }: Pick<ControlsProps, 'chart' | 'change' | 'colors'>) {
  const palettes = PALETTES.map(({ scheme, name }) => ({
    id: scheme ?? 'theme',
    name,
    colors: paletteSwatches(chart, scheme),
  }));
  const color = chart.encoding.color;
  const range =
    color && 'condition' in color && colors
      ? [...colors.values()]
      : color && 'field' in color
        ? color.scale?.range
        : undefined;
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
