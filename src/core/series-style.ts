/** Resolves series swatches and keeps the palette stable when one color changes. */

import type { ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { encodingRows } from './composition';
import { OperationRefusedError } from './operations/types';

/** Lists the distinct names in the plotted color field, in observation order. */
export function seriesNames(chart: ChartSpec, rows: DataRow[]): string[] {
  const color = chart.encoding.color;
  if (!color || !('field' in color)) return [];
  return [...new Set(rows.map((row) => String(row[color.field] ?? '')))];
}

/**
 * Lists the actual rendered swatches, including authored ranges and theme strategies.
 * @throws {Error} When OpenChart cannot compile the chart.
 */
export function seriesColors(chart: ChartSpec): Map<string, string> {
  const colors = new Map<string, string>();
  const color = chart.encoding.color;
  if (!color || !('field' in color)) return colors;
  const layout = compileChart(chart, { width: 1280, height: 720, onWarn: () => {} });
  for (const mark of layout.marks) {
    const datum = Array.isArray(mark.data) ? mark.data[0] : mark.data;
    const value = mark.type === 'line' ? mark.stroke : 'fill' in mark ? mark.fill : undefined;
    if (datum && typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))
      colors.set(String(datum[color.field] ?? ''), value);
  }
  if ('entries' in layout.legend)
    for (const entry of layout.legend.entries) {
      if (!colors.has(entry.label) && /^#[0-9a-f]{6}$/i.test(entry.color))
        colors.set(entry.label, entry.color);
    }
  return colors;
}

/** Freeze the current mapping before changing a swatch; other series do not move. */
export function changeSeriesColor(
  chart: ChartSpec,
  colors: Map<string, string>,
  name: string,
  value: string,
): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color)) return chart;
  const domain = [...new Set([...(color.scale?.domain ?? []).map(String), ...colors.keys()])];
  const range = domain.map((key) =>
    key === name
      ? value
      : (colors.get(key) ??
        color.scale?.range?.[(color.scale?.domain ?? []).map(String).indexOf(key)]),
  );
  return {
    ...chart,
    encoding: { ...chart.encoding, color: { ...color, scale: { ...color.scale, domain, range } } },
  } as ChartSpec;
}

/**
 * Changes the swatch for a plotted series while preserving the rest of its palette.
 * @throws {OperationRefusedError} When the series is absent or has no editable color.
 * @throws {Error} When the chart's observations or colors cannot be resolved.
 */
export function withSeriesColor(chart: ChartSpec, name: string, color: string): ChartSpec {
  const series = name ? `the ${name} series` : 'the blank series';
  if (!seriesNames(chart, encodingRows(chart)).includes(name)) {
    throw new OperationRefusedError(`There is no ${name || 'blank'} series in this chart.`);
  }
  const colors = seriesColors(chart);
  const current = colors.get(name);
  if (current === undefined)
    throw new OperationRefusedError(`There is no editable color for ${series}.`);
  return current.toLowerCase() === color ? chart : changeSeriesColor(chart, colors, name, color);
}
