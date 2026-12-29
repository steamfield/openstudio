/** Refine controls for color-controls. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { readBoolean, readOptional, readRef, readString } from '../operations/define';
import { categoryField, exactColors, seriesColors, singleColorOf } from '../series-style';
import type { RefineControl } from './controls';

function highlightColor(chart: ChartSpec) {
  const color = seriesColors(chart).get(highlightOf(chart)[0]);
  if (color === undefined) throw new Error('There is no editable highlight color.');
  return { color };
}

/** Reads color operation inputs and bounds their edits. @throws Error From swatch resolution or an invalid reference. */
export const COLOR_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'colors.setByValue': {
    read: (chart: ChartSpec) => ({
      scheme: colorModeOf(chart) === 'value' ? paletteOf(chart) : null,
    }),
    touches: () => ['/encoding/color', '/mark/fill', '/mark/stroke', '/mark/color'],
  },
  'colors.setHighlightColor': {
    read: highlightColor,
    touches: () => ['/encoding/color/scale'],
  },
  'colors.setSeriesColor': {
    read: (chart: ChartSpec, input: unknown) => {
      const ref = readRef(input, 'ref');
      if (ref.kind !== 'series') throw new Error('Expected a series reference.');
      const preserveOthers = readOptional(input, 'preserveOthers', readBoolean);
      const color = seriesColors(chart).get(ref.name);
      if (preserveOthers) return { ref, color: color ?? null, preserveOthers };
      if (color === undefined)
        throw new Error(`There is no editable color for the ${ref.name} series.`);
      return preserveOthers === undefined ? { ref, color } : { ref, color, preserveOthers };
    },
    touches: () => ['/encoding/color'],
  },
  'colors.setPalette': {
    read: (chart: ChartSpec) => ({ scheme: paletteOf(chart) }),
    touches: (chart) =>
      colorModeOf(chart) === 'exact'
        ? ['/encoding/color']
        : ['/encoding/color/scale', '/encoding/color/highlight'],
  },
  'colors.setSingleColor': {
    read: (chart: ChartSpec) => ({ color: singleColorOf(chart) }),
    touches: () => ['/encoding/color', '/mark'],
  },
  'colors.setHighlight': {
    read: (chart: ChartSpec, input: unknown) => {
      const values = highlightOf(chart);
      if (readOptional(input, 'color', readString) === undefined) return { values };
      return { values, ...highlightColor(chart) };
    },
    touches: () => ['/encoding/color'],
  },
};

/** Reads the color mode. @throws Never. */
export function colorModeOf(
  chart: ChartSpec,
): 'single' | 'exact' | 'category' | 'series' | 'highlight' | 'value' {
  const color = chart.encoding.color;
  if (exactColors(chart)) return 'exact';
  if (!color || !('field' in color)) return 'single';
  if (color.type === 'quantitative') return 'value';
  if (highlightOf(chart).length) return 'highlight';
  return markOf(chart) !== 'arc' && color.field === categoryField(chart) ? 'category' : 'series';
}
/** Reads highlighted categories or series. @throws Never. */
export function highlightOf(chart: ChartSpec): string[] {
  const color = chart.encoding.color;
  const highlight = color && 'field' in color ? color.highlight : undefined;
  return typeof highlight === 'string' ? [highlight] : (highlight ?? []);
}
/** Reads the authored scheme. @throws Never. */
export function paletteOf(chart: ChartSpec): string | null {
  const color = chart.encoding.color;
  return color && 'field' in color ? (color.scale?.scheme ?? null) : null;
}
