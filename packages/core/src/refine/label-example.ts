/** Values and number formatting used by label examples in Refine. */
import {
  type ChartSpec,
  computeFieldFormatContext,
  defaultNumberFormatter,
  type FieldFormatContext,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { encodingRows } from '../composition';
import { decimalsIn } from '../number-format';
import { labelAffixesOf, stackOf } from './readers';

/** The context a chart formats a field's values with, including the decimals they share. @throws Never. */
export function chartFormatContext(values: readonly unknown[]): FieldFormatContext {
  // OpenChart shares up to two decimals between the values it doesn't abbreviate.
  const rounded = values.flatMap((value) =>
    typeof value === 'number' && Math.abs(value) < 1000 ? [Number(value.toFixed(2))] : [],
  );
  return {
    ...computeFieldFormatContext(values, 'chart'),
    fractionDigits: decimalsIn(rounded),
  };
}

/** Formats a value with the authored format and surrounding text. @throws Never. */
export function formatExample(
  value: number,
  format: string | undefined,
  context: FieldFormatContext | undefined,
  prefix = '',
  suffix = '',
): string {
  const formatter = resolveNumberFormatter(format, context) ?? defaultNumberFormatter(context);
  return `${prefix}${formatter(value)}${suffix}`;
}

/** Collects label values, using shares for percent stacks and automatically formatted arcs.
 * @throws Error When chart transforms cannot prepare observations.
 */
export function labelValues(chart: ChartSpec): number[] {
  const arc = markOf(chart) === 'arc';
  const axis = chart.encoding.x?.type === 'quantitative' ? 'x' : 'y';
  const field = arc ? chart.encoding.theta?.field : chart.encoding[axis]?.field;
  if (!field) return [];
  const observations = encodingRows(chart).flatMap((row) => {
    const value = row[field];
    return typeof value === 'number' && Number.isFinite(value) ? [{ row, value }] : [];
  });
  const values = observations.map(({ value }) => value);
  if (arc && !labelAffixesOf(chart).format) {
    const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
    return values.map((value) => (total > 0 ? value / total : 0));
  }
  if (markOf(chart) !== 'bar' || stackOf(chart) !== 'percent') return values;
  const category = chart.encoding[axis === 'x' ? 'y' : 'x'];
  const groupFields = [
    category?.field,
    chart.encoding.column?.field,
    chart.encoding.row?.field,
    chart.encoding.facet?.field,
  ].filter((field) => field !== undefined);
  const keys = observations.map(({ row }) =>
    JSON.stringify(groupFields.map((field) => row[field])),
  );
  const totals = new Map<string, number>();
  for (const [index, value] of values.entries())
    totals.set(keys[index], (totals.get(keys[index]) ?? 0) + Math.max(0, value || 0));
  return values.map((value, index) => {
    const total = totals.get(keys[index]) ?? 0;
    return total > 0 ? value / total : 0;
  });
}
