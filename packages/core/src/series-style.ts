/** Resolves series swatches and keeps the palette stable when one color changes. */

import { type ChartSpec, type DataRow, getRepresentativeColor } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { deriveChartType, markOf } from './chart-type';
import { encodingRows } from './composition';
import { OperationRefusedError } from './operations/types';
import { colorTargetNoun } from './refine/orientation';

/** Lists the distinct names in the plotted color field, in observation order. @throws Never. */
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
  const individual = exactColors(chart);
  if (individual)
    return new Map(individual.map(({ test, value }) => [String(test.equal ?? ''), value]));
  const colors = new Map<string, string>();
  const color = chart.encoding.color;
  if (!color || !('field' in color)) return colors;
  const layout = compileChart(structuredClone(chart), {
    width: 1280,
    height: 720,
    onWarn: () => {},
  });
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

/**
 * Preserve automatic highlight colors when filtering changes the palette order. Keep the
 * unused swatches for when the filter clears, without adding filtered names to the domain.
 * @throws Error when OpenChart cannot run the transforms or resolve the previous swatches.
 */
export function keepFilteredColors(before: ChartSpec, after: ChartSpec): ChartSpec {
  const color = before.encoding.color;
  if (!color || !('field' in color) || !color.highlight || color.scale?.domain) return after;
  const domain = seriesNames(after, encodingRows(after));
  const original = seriesNames(before, encodingRows(before));
  if (!domain.length || domain.every((name, i) => original[i] === name)) return after;
  const { highlight: _highlight, ...unmuted } = color;
  const chart = { ...before };
  chart.encoding = { ...before.encoding, color: unmuted };
  const colors = seriesColors(chart);
  const names = new Set([...domain, ...original]);
  const range = Array.from(names, (name) => colors.get(name));
  if (!range.every((value): value is string => value !== undefined)) return after;
  const next = { ...after };
  next.encoding = {
    ...after.encoding,
    color: { ...color, scale: { ...color.scale, domain, range } },
  };
  return next;
}

/** Freeze the current mapping before changing a swatch; other series do not move. @throws Never. */
export function changeSeriesColor(
  chart: ChartSpec,
  colors: Map<string, string>,
  name: string,
  value: string,
): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color)) return chart;
  const authoredDomain = (color.scale?.domain ?? []).map(String);
  const domain: string[] = [];
  const range: string[] = [];
  for (const key of new Set([...authoredDomain, ...colors.keys()])) {
    const resolved =
      key === name ? value : (colors.get(key) ?? color.scale?.range?.[authoredDomain.indexOf(key)]);
    if (typeof resolved !== 'string') continue;
    domain.push(key);
    range.push(resolved);
  }
  const next = { ...chart };
  next.encoding = {
    ...chart.encoding,
    color: { ...color, scale: { ...color.scale, domain, range } },
  };
  return next;
}

/**
 * Changes the swatch for a plotted series while preserving the rest of its palette.
 * @throws {OperationRefusedError} When the series is absent or has no editable color.
 * @throws {Error} When the chart's observations or colors cannot be resolved.
 */
export function withSeriesColor(chart: ChartSpec, name: string, color: string): ChartSpec {
  const noun = colorTargetNoun(chart);
  const series = name ? `the ${name} series` : 'the blank series';
  if (!seriesNames(chart, encodingRows(chart)).includes(name)) {
    throw new OperationRefusedError(`There is no ${name || 'blank'} ${noun} in this chart.`);
  }
  const colors = seriesColors(chart);
  const current = colors.get(name);
  if (current === undefined)
    throw new OperationRefusedError(`There is no editable color for ${series}.`);
  return current.toLowerCase() === color ? chart : changeSeriesColor(chart, colors, name, color);
}

/** Reads the category field using the chart's orientation. @throws Never. */
export function categoryField(chart: ChartSpec): string | undefined {
  const { color, x, y } = chart.encoding;
  if (markOf(chart) === 'arc') return color && 'field' in color ? color.field : undefined;
  return x?.type === 'quantitative' && y?.type !== 'quantitative' ? y?.field : x?.field;
}

/** Reads authored paint or the editable rendered mark's color. @throws Error When no mark color can be resolved or compilation fails. */
export function singleColorOf(chart: ChartSpec): string {
  const color = chart.encoding.color;
  if (color && 'value' in color && typeof color.value === 'string')
    return color.value.toLowerCase();
  if ((!color || !('field' in color)) && typeof chart.mark !== 'string') {
    const paint = chart.mark.type === 'line' ? chart.mark.stroke : chart.mark.fill;
    if (paint) return getRepresentativeColor(paint).toLowerCase();
  }
  const base = structuredClone(chart);
  if (exactColors(base)) delete base.encoding.color;
  const marks = compileChart(base, {
    width: 1280,
    height: 720,
    onWarn: () => {},
  }).marks;
  const mark = ['point', 'circle', 'lollipop'].includes(markOf(chart))
    ? marks.find((candidate) => candidate.type === 'point')
    : marks[0];
  const paint = mark && ('fill' in mark ? mark.fill : 'stroke' in mark ? mark.stroke : undefined);
  if (!paint) throw new Error('There is no rendered color in this chart.');
  return getRepresentativeColor(paint).toLowerCase();
}

/** Reads only editable equality conditions on the category axis. @throws Never. */
export function exactColors(chart: ChartSpec) {
  const color = chart.encoding.color;
  if (!color || !('condition' in color) || !['bar', 'column'].includes(deriveChartType(chart)))
    return;
  const field = categoryField(chart);
  const conditions = Array.isArray(color.condition) ? color.condition : [color.condition];
  const colors = [];
  const names = new Set<string>();
  for (const { test, value } of conditions) {
    if (
      !('field' in test) ||
      test.field !== field ||
      !('equal' in test) ||
      Object.keys(test).length !== 2 ||
      typeof value !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(value)
    )
      return;
    const name = String(test.equal ?? '');
    if (names.has(name)) return;
    names.add(name);
    colors.push({ test: { field: test.field, equal: test.equal }, value });
  }
  return colors;
}
