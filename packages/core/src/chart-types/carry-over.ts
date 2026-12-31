/** Settings transfer between chart types. */
import type {
  Annotation,
  ChartSpec,
  DataRow,
  Encoding,
  EncodingChannel,
  GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { encodingFields, encodingRows, fieldChannel, visibleFields } from '../composition';
import { readColorScale, recolorColorScale, writeColorScale } from '../geography/color-scale';
import { REGION_KEY_FIELD } from '../geography/types';
import { readColorScaleInput } from '../operations/map-input';
import { OperationInputError, type OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import { categoryField, exactColors } from '../series-style';
import { chartOf, mapOf, type SupportedSpec, tableOf } from '../spec-kind';
import { barRotation } from './bar-rotation';
import { groupsRows } from './build-base';
import { chartTypeMetadata } from './metadata';
import { markOf, seriesField } from './shape';
import { channelUnits } from './unit-defaults';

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
  const rotation = before && barRotation(before, chart);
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
  return keepHighlights(carryPaint(before, carryDocumentSettings(before, carried, rows)), rows);
}

/** One authored color follows the marks: a line is stroked, an area is both, the rest are filled. */
function carryPaint(before: ChartSpec | null, next: ChartSpec): ChartSpec {
  if (!before || before.encoding.color || next.encoding.color || typeof before.mark === 'string')
    return next;
  const paint = before.mark.type === 'line' ? before.mark.stroke : before.mark.fill;
  if (typeof paint !== 'string' || !offers(next, 'colors.setSingleColor')) return next;
  const mark = typeof next.mark === 'string' ? { type: next.mark } : next.mark;
  const carried = { ...next };
  if (mark.type === 'line') carried.mark = { ...mark, stroke: paint };
  else if (mark.type === 'area') carried.mark = { ...mark, fill: paint, stroke: paint };
  else carried.mark = { ...mark, fill: paint };
  return carried;
}

/** Discard only highlights whose marks are gone. A grouping field must still split the series.
 * @throws Error when the chart's transforms cannot run.
 */
export function keepHighlights(chart: ChartSpec, rows?: readonly DataRow[]): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color) || !color.highlight) return chart;
  const names = new Set((rows ?? encodingRows(chart)).map((row) => String(row[color.field] ?? '')));
  const values = typeof color.highlight === 'string' ? [color.highlight] : color.highlight;
  const kept = values.filter((name) => names.has(name));
  if (kept.length === values.length) return chart;
  const encoding = { ...chart.encoding };
  if (kept.length) encoding.color = { ...color, highlight: kept };
  else if (seriesField(chart) || markOf(chart) === 'arc') {
    const { highlight: _highlight, ...rest } = color;
    encoding.color = rest;
  } else delete encoding.color;
  const next = { ...chart };
  next.encoding = encoding;
  return next;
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

/** Only categories need an observed value. A target can lie beyond every observation. */
function anchorFits(
  value: string | number,
  channel: EncodingChannel | undefined,
  rows: readonly DataRow[],
): boolean {
  if (!channel) return false;
  if (channel.type === 'nominal' || channel.type === 'ordinal')
    return rows.some(
      (row) => row[channel.field] != null && categoryValue(row[channel.field]) === String(value),
    );
  if (channel.type === 'temporal') return Number.isFinite(new Date(value).getTime());
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (channel.scale?.type !== 'log' || value > 0)
  );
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
  if (previous.field === next.field && previous.highlight)
    next = { ...next, highlight: previous.highlight };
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

/** Titles follow the field when the axes swap places. */
export function axisTitles(project: StudioProject): Record<string, string> {
  const chart = chartOf(project.spec);
  if (!chart) return project.tableSettings?.axisTitles ?? {};
  return Object.fromEntries(
    [chart.encoding.x, chart.encoding.y].flatMap((channel) =>
      channel?.axis && typeof channel.axis.title === 'string' && channel.axis.title
        ? [[channel.field, channel.axis.title]]
        : [],
    ),
  );
}

/** An imported map can have more steps than the editor accepts in a saved scale. */
export function editableScale(map: GeoMapSpec) {
  const scale = readColorScale(map);
  if (!scale) return;
  try {
    return readColorScaleInput(scale);
  } catch (cause) {
    if (!(cause instanceof OperationInputError)) throw cause;
  }
}

/** Keep only editable settings while a table replaces the axes or map. Rebuild the scale
 * on the newly matched rows so a changed value also changes the equal-range breaks. */
export function carryTableSettings(before: StudioProject, built: StudioProject): StudioProject {
  if (tableOf(built.spec)) {
    if (tableOf(before.spec)) return built;
    const map = mapOf(before.spec);
    if (map && before.geography?.source.kind === 'bundled') {
      const channel = map.encoding.color;
      const color = channel && {
        field: channel.field,
        scheme: channel.scale?.scheme,
        scale: editableScale(map),
      };
      return { ...built, tableSettings: { geography: before.geography, color } };
    }
    const chart = chartOf(before.spec);
    if (chart) {
      const { data: _rows, fields: _fields, ...design } = chart;
      const stack = before.recipe.find((step) => step.kind === 'stack' && step.owner === 'columns');
      return {
        ...built,
        tableSettings: { chart: design, ...(stack?.kind === 'stack' && { stack }) },
      };
    }
    return built;
  }
  if (!before.tableSettings) return built;
  const { tableSettings: _saved, ...project } = built;
  const { color, axisTitles: titles } = before.tableSettings;
  const chart = chartOf(project.spec);
  if (chart && titles) {
    const restored = { ...chart };
    restored.encoding = { ...chart.encoding };
    for (const key of ['x', 'y'] as const) {
      const channel = restored.encoding[key];
      if (channel && Object.hasOwn(titles, channel.field))
        restored.encoding[key] = {
          ...channel,
          axis: { ...channel.axis, title: titles[channel.field] },
        };
    }
    return { ...project, spec: restored };
  }
  const map = mapOf(project.spec);
  if (
    !map?.encoding.color ||
    !color ||
    color.field === REGION_KEY_FIELD ||
    project.geography?.match?.columns.includes(color.field) ||
    !visibleFields(map).includes(color.field)
  )
    return project;
  const measure = channelUnits(fieldChannel(map, color.field), project.columns);
  const colored = recolorColorScale(
    { ...map, encoding: { ...map.encoding, color: measure } },
    color.scheme,
  );
  const spec =
    measure.type === 'quantitative'
      ? writeColorScale(colored, color.scale ?? { mode: 'continuous' })
      : colored;
  return { ...project, spec };
}
