/** Builds color spec changes for Refine operations. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { otherMarksChange } from '../exact-color';
import { highlightOf } from '../refine/color-controls';
import { colorTargetNoun } from '../refine/orientation';
import {
  categoryField,
  changeSeriesColor,
  exactColors,
  seriesColors,
  withSeriesColor,
} from '../series-style';
import { withoutMarkPaint } from '../theme/chart-theme';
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

/** Sets a named palette or restores the theme palette. @throws OperationRefusedError When no color field exists or observations cannot be drawn. @throws Error When transforms fail. */
export function withPalette(chart: ChartSpec, scheme: string | null): ChartSpec {
  if (exactColors(chart)) chart = withCategoryColor(chart);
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
  return withUnmutedColors(chart, (unhighlighted) => {
    const edited = values.reduce((next, name) => withSeriesColor(next, name, color), unhighlighted);
    if (edited !== unhighlighted) return edited;
    // A match in the light palette still needs an explicit range to hold in dark mode.
    return changeSeriesColor(unhighlighted, seriesColors(unhighlighted), values[0], color);
  });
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
  if (color && 'field' in color && color.type !== 'quantitative') return color;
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
  if (exactColors(chart))
    throw new OperationRefusedError(
      'Highlight would replace individual colors. Reset them in Colors first.',
    );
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

/**
 * Edits one condition and restores the original fallback when the last one goes.
 * @throws {OperationRefusedError} If the target is ambiguous or preservation cannot be verified.
 * @throws {Error} When the chart's transforms fail.
 */
export function withExactColor(chart: ChartSpec, name: string, value: string | null): ChartSpec {
  const field = categoryField(chart);
  const noun = deriveChartType(chart);
  if (!field || (noun !== 'bar' && noun !== 'column'))
    throw new OperationRefusedError('Individual colors require a one-color bar or column chart.');
  const color = chart.encoding.color;
  const target = name || 'blank';
  if (color && 'field' in color)
    throw new OperationRefusedError(
      `This palette can change other colors in dark mode. Highlight ${target} and mute other ${noun}s, or cancel.`,
    );
  const conditions = exactColors(chart);
  if (color && 'condition' in color && !conditions)
    throw new OperationRefusedError('This chart uses custom color rules. Choose one color first.');
  const next = conditions ?? [];
  const index = next.findIndex(({ test }) => String(test.equal ?? '') === name);
  if (value === null) {
    if (index < 0)
      throw new OperationRefusedError(`The ${target} ${noun} has no individual color to reset.`);
    next.splice(index, 1);
  } else {
    const equal = uniqueCategory(chart, field, name, noun);
    next[index < 0 ? next.length : index] = { test: { field, equal }, value };
  }
  const encoding = { ...chart.encoding };
  const fallback = color?.value === undefined ? {} : { value: color.value };
  if (next.length) encoding.color = { ...fallback, condition: next };
  else if (color?.value !== undefined) encoding.color = { value: color.value };
  else delete encoding.color;
  const edited = checkedEncoding(chart, encoding);
  if (value !== null && otherMarksChange(chart, edited, [name], value))
    throw new OperationRefusedError(
      `The ${target} ${noun} cannot be recolored on its own in both themes.`,
    );
  return edited;
}

function uniqueCategory(chart: ChartSpec, field: string, name: string, noun: string) {
  const target = name || 'blank';
  const matches = encodingRows(chart).filter((row) => String(row[field] ?? '') === name);
  if (!matches.length)
    throw new OperationRefusedError(`There is no ${target} ${noun} in this chart.`);
  if (matches.length > 1)
    throw new OperationRefusedError(
      `More than one ${noun} is named ${target}. Choose a unique category.`,
    );
  return matches[0][field];
}
