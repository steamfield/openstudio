/** Settings transfer between chart types. */
import type {
  Annotation,
  ChartSpec,
  DataRow,
  Encoding,
  EncodingChannel,
} from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { encodingFields, encodingRows } from '../composition';
import type { OperationName } from '../operations/types';
import { categoryField, exactColors } from '../series-style';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { barRotation } from './bar-rotation';
import { groupsRows } from './build-base';
import { chartTypeMetadata } from './metadata';
import { markOf, seriesField } from './shape';

/**
 * Keeps accessibility, tooltip fields, annotations that fit the new axes, colors for remaining values,
 * the height, chrome layout and responsive rules, and the line styles and end labels the new type offers.
 * @throws {Error} When encodingRows cannot run the destination's authored transforms.
 */
export function carryOver(previous: SupportedSpec, next: SupportedSpec): SupportedSpec {
  if (
    !('type' in previous && previous.type === 'table') &&
    !('type' in next && next.type === 'table') &&
    'height' in previous &&
    previous.height !== undefined
  )
    next = { ...next, height: previous.height };
  const a11y = 'a11y' in previous ? previous.a11y : undefined;
  const chart = chartOf(next);
  if (!chart) return { ...next, a11y };
  const rows = encodingRows(next);
  const before = chartOf(previous);
  const rotation = before && barRotation(before, chart, rows);
  const notes = rotation ? rotation.annotations : before?.annotations;
  const carried = {
    ...chart,
    a11y,
    annotations: notes?.filter((note) => annotationFits(note, chart, rows)),
  };
  if (before?.description !== undefined) carried.description = before.description;
  else delete carried.description;
  carried.encoding = { ...(rotation?.encoding ?? chart.encoding) };
  // A rebuild can retain an inline aggregate even when the chart type changes.
  if (groupsRows(carried)) delete carried.encoding.key;
  const fields = new Set(encodingFields(next));
  // Histogram bins have no source-row fields for the tooltip.
  const tooltip = markOf(chart) === 'histogram' ? undefined : before?.encoding.tooltip;
  const channels = Array.isArray(tooltip) ? tooltip : tooltip ? [tooltip] : [];
  const keptTooltip = channels.filter(({ field }) => fields.has(field));
  if (keptTooltip.length) carried.encoding.tooltip = keptTooltip;
  else delete carried.encoding.tooltip;
  if (!rotation)
    carried.encoding.color = carryColors(before?.encoding.color, chart.encoding.color, rows);
  if (before && !carried.encoding.color)
    carried.encoding.color = carryIndividualColors(before, carried, rows);
  return carryDocumentSettings(before, carried, rows);
}

/**
 * Chart builds start from compose's defaults, so the authored layout settings come back here.
 * Line styles and end labels return only when the new type's Refine panel offers them, since
 * that list is what the editor treats as the settings a type supports.
 */
function carryDocumentSettings(
  before: ChartSpec | null,
  next: ChartSpec,
  rows: readonly DataRow[],
): ChartSpec {
  if (!before) return next;
  const carried = { ...next };
  if (before.chromeLayout !== undefined) carried.chromeLayout = before.chromeLayout;
  if (before.responsive !== undefined) carried.responsive = before.responsive;
  const seriesStyles = offers(next, 'lines.setSeriesStyle')
    ? keptSeriesStyles(before.seriesStyles, next, rows)
    : undefined;
  if (seriesStyles) carried.seriesStyles = seriesStyles;
  else delete carried.seriesStyles;
  if (before.endpointLabels !== undefined && offers(next, 'labels.setEndpointLabels'))
    carried.endpointLabels = before.endpointLabels;
  else delete carried.endpointLabels;
  return carried;
}

function offers(chart: ChartSpec, operation: OperationName): boolean {
  const refine = chartTypeMetadata(deriveChartType(chart))?.refine ?? [];
  return refine.some(({ operations }) => operations.includes(operation));
}

/** Styles stay only for series the new chart still draws. */
function keptSeriesStyles(
  styles: ChartSpec['seriesStyles'],
  next: ChartSpec,
  rows: readonly DataRow[],
): ChartSpec['seriesStyles'] {
  const field = seriesField(next);
  if (!styles || !field) return undefined;
  const names = new Set(rows.map((row) => categoryValue(row[field])));
  const kept = Object.entries(styles).filter(([name]) => names.has(name));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** Checks every anchor against its destination axis, including both range endpoints. */
function annotationFits(note: Annotation, chart: ChartSpec, rows: readonly DataRow[]): boolean {
  const { x, y } = chart.encoding;
  if (!x && !y) return false;
  const xs = note.type === 'range' ? [note.x1, note.x2] : [note.x];
  const ys = note.type === 'range' ? [note.y1, note.y2] : [note.y];
  return (
    xs.every((value) => value === undefined || anchorFits(value, x, rows)) &&
    ys.every((value) => value === undefined || anchorFits(value, y, rows))
  );
}

/** Checks membership for categories and the observed extent for continuous axes. */
function anchorFits(
  value: string | number,
  channel: EncodingChannel | undefined,
  rows: readonly DataRow[],
): boolean {
  if (!channel) return false;
  const values = rows.map((row) => row[channel.field]);
  if (channel.type === 'nominal' || channel.type === 'ordinal')
    return values.some((candidate) => categoryValue(candidate) === String(value));
  if (channel.type === 'quantitative' && typeof value !== 'number') return false;
  const position = axisNumber(value, channel.type);
  if (!Number.isFinite(position)) return false;
  const numbers = values
    .map((candidate) => axisNumber(candidate, channel.type))
    .filter(Number.isFinite);
  return (
    numbers.some((candidate) => candidate <= position) &&
    numbers.some((candidate) => candidate >= position)
  );
}

/** Reads date timestamps or numeric values without coercing missing values to zero. */
function axisNumber(value: unknown, type: EncodingChannel['type']): number {
  if (type === 'temporal' && (typeof value === 'string' || typeof value === 'number'))
    return new Date(value).getTime();
  if (type === 'quantitative' && typeof value === 'string' && value.trim() !== '')
    return Number(value);
  return typeof value === 'number' ? value : Number.NaN;
}

/** A non-stringifiable cell cannot match a scalar annotation or scale key. */
function categoryValue(value: unknown): string | undefined {
  try {
    return String(value);
  } catch {
    return undefined;
  }
}

/** Transfers matching domain/range pairs only when the destination has no authored scale. */
function carryColors(
  previous: Encoding['color'],
  next: Encoding['color'],
  rows: readonly DataRow[],
): Encoding['color'] {
  if (!next || !('field' in next) || next.scale) return next;
  if (!previous || !('field' in previous)) return next;
  const { domain, range } = previous.scale ?? {};
  if (!domain || !range) return next;
  const values = new Set(rows.map((row) => categoryValue(row[next.field])));
  const keptDomain = domain.slice();
  const keptRange = range.slice(0, domain.length);
  for (let index = domain.length - 1; index >= 0; index--) {
    if (index < range.length && values.has(String(domain[index]))) continue;
    keptDomain.splice(index, 1);
    keptRange.splice(index, 1);
  }
  if (!keptDomain.length) return next;
  return { ...next, scale: { domain: keptDomain, range: keptRange } };
}

/** A rotated bar still identifies the same observation by its category. */
function carryIndividualColors(before: ChartSpec, after: ChartSpec, rows: readonly DataRow[]) {
  const color = before.encoding.color;
  if (!color || !('condition' in color) || !['bar', 'column'].includes(deriveChartType(after)))
    return;
  const field = categoryField(after);
  if (!field || field !== categoryField(before)) return;
  const available = new Set(rows.map((row) => row[field]));
  const condition = exactColors(before)?.filter(({ test }) => available.has(test.equal));
  if (condition?.length) return { ...color, condition };
}
