/** Builds color spec changes for Refine operations. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { highlightOf } from '../refine/color-controls';
import { colorTargetNoun } from '../refine/orientation';
import { categoryField, withSeriesColor } from '../series-style';
import { checkedEncoding } from './refine-chart-spec';
import { OperationRefusedError } from './types';

/** Adds category colors for an individually colored bar or column. @throws OperationRefusedError When categories cannot draw the observations. @throws Error When transforms fail. */
export function withCategoryColor(chart: ChartSpec): ChartSpec {
  const field = categoryField(chart);
  if (colorTargetNoun(chart) === 'series' || 'field' in (chart.encoding.color ?? {}) || !field)
    return chart;
  return checkedEncoding(chart, {
    ...chart.encoding,
    color: { field, type: 'nominal', legend: null },
  });
}

function withoutMarkPaint(mark: ChartSpec['mark']): ChartSpec['mark'] {
  if (typeof mark === 'string') return mark;
  const next = { ...mark };
  delete next.fill;
  delete next.stroke;
  if ('color' in next) delete next.color;
  return next;
}

/** Sets a named palette or restores the theme palette. @throws OperationRefusedError When no color field exists or observations cannot be drawn. @throws Error When transforms fail. */
export function withPalette(chart: ChartSpec, scheme: string | null): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color))
    throw new OperationRefusedError('This chart has one color. Color the bars by category first.');
  const next = { ...color, scale: { ...color.scale } };
  delete next.scale.range;
  if (scheme === null) delete next.scale.scheme;
  else next.scale.scheme = scheme;
  return checkedEncoding(chart, { ...chart.encoding, color: next });
}

/** Sets or clears value coloring and clears conflicting mark paint. @throws OperationRefusedError When no value axis exists or observations cannot be drawn. @throws Error When transforms fail. */
export function withByValue(chart: ChartSpec, scheme: string | null): ChartSpec {
  const encoding = { ...chart.encoding };
  if (scheme === null) {
    // Only value coloring is turned off; category colors are not this control's to remove.
    const color = encoding.color;
    if (!color || !('field' in color) || color.type !== 'quantitative') return chart;
    delete encoding.color;
    return checkedEncoding(chart, encoding);
  }
  const value = [encoding.x, encoding.y].find((channel) => channel?.type === 'quantitative');
  if (!value) throw new OperationRefusedError('This chart has no value axis.');
  encoding.color = { field: value.field, type: 'quantitative', scale: { scheme } };
  const next = checkedEncoding(chart, encoding);
  next.mark = withoutMarkPaint(chart.mark);
  return next;
}

/** Edits the original colors while preserving highlight. @throws OperationRefusedError When the edit is refused or observations cannot be drawn. @throws Error When transforms or the edit fail. */
export function withUnmutedColors(
  chart: ChartSpec,
  edit: (chart: ChartSpec) => ChartSpec,
): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color) || color.highlight === undefined) return edit(chart);
  const unhighlighted = { ...color };
  delete unhighlighted.highlight;
  const changed = edit(checkedEncoding(chart, { ...chart.encoding, color: unhighlighted }));
  return checkedEncoding(changed, {
    ...changed.encoding,
    color: { ...color, ...changed.encoding.color, highlight: color.highlight },
  });
}

/** Changes highlighted swatches without changing muted colors. @throws OperationRefusedError When highlight is off or a swatch is not editable. @throws Error When transforms or compilation fail. */
export function withHighlightColor(chart: ChartSpec, color: string): ChartSpec {
  const values = highlightOf(chart);
  if (!values.length) throw new OperationRefusedError('Turn on highlight first.');
  return withUnmutedColors(chart, (unhighlighted) =>
    values.reduce((next, name) => withSeriesColor(next, name, color), unhighlighted),
  );
}

/** Uses one mark color while preserving unrelated mark settings. @throws OperationRefusedError When one color merges series or observations cannot be drawn. @throws Error When transforms fail. */
export function withSingleColor(chart: ChartSpec, color: string): ChartSpec {
  if (seriesField(chart))
    throw new OperationRefusedError(
      'One color would merge the series. Use Highlight, or remove Group by in Columns.',
    );
  const encoding = { ...chart.encoding };
  delete encoding.color;
  const next = checkedEncoding(chart, encoding);
  const cleared = withoutMarkPaint(chart.mark);
  const mark = typeof cleared === 'string' ? { type: cleared } : cleared;
  if (mark.type === 'line') next.mark = { ...mark, stroke: color };
  else if (mark.type === 'area') next.mark = { ...mark, fill: color, stroke: color };
  else next.mark = { ...mark, fill: color };
  return next;
}

function highlightChannel(chart: ChartSpec): EncodingChannel {
  const color = chart.encoding.color;
  if (color && 'field' in color) return color;
  const field = categoryField(chart);
  const category = [chart.encoding.x, chart.encoding.y].find((channel) => channel?.field === field);
  const categoryType = category?.type;
  if (
    field &&
    (categoryType === 'nominal' ||
      categoryType === 'ordinal' ||
      (colorTargetNoun(chart) === 'column' && categoryType === 'temporal'))
  )
    return { field, type: 'nominal', legend: null };
  throw new OperationRefusedError(
    'Highlight needs series or categories. Choose a Group by column in Chart type first.',
  );
}

/** Sets or clears the highlighted categories or series. @throws OperationRefusedError When a category is absent or observations cannot be drawn. @throws Error When transforms fail. */
export function withHighlight(chart: ChartSpec, values: string[]): ChartSpec {
  if (!values.length) {
    const color = chart.encoding.color;
    if (!color || !('field' in color)) return chart;
    const next = { ...color };
    delete next.highlight;
    return checkedEncoding(chart, { ...chart.encoding, color: next });
  }
  const color = highlightChannel(chart);
  const names = encodingRows(chart).map((row) => String(row[color.field] ?? ''));
  for (const value of values) {
    if (!names.includes(value))
      throw new OperationRefusedError(
        `There is no ${value || 'blank'} ${colorTargetNoun(chart)} in this chart.`,
      );
  }
  const next = { ...color, highlight: values };
  return checkedEncoding(chart, { ...chart.encoding, color: next });
}
