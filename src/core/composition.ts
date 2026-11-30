/** Chart composition, its data fields, and the rules each mark requires. */
import type {
  ChartSpec,
  DataRow,
  Encoding,
  EncodingChannel,
  TableSpec,
} from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { fieldType } from './document';
import { chartOf, type SupportedSpec, tableOf } from './spec-kind';

/** The display name for each supported composition. */
export const compositionNames = {
  bar: 'Bars',
  line: 'Lines',
  area: 'Area',
  point: 'Scatter',
  lollipop: 'Lollipop',
  range: 'Interval / before & after',
  histogram: 'Histogram',
  table: 'Table',
} as const;

/** A chart or table composition the editor can build. */
export type Composition = keyof typeof compositionNames;

/** Whether a name identifies a composition the editor can build. */
export function isComposition(name: string): name is Composition {
  return Object.hasOwn(compositionNames, name);
}

/** Fields other than row identity fields, in the order they appear in the data. */
export function visibleFields(spec: SupportedSpec): string[] {
  return [...new Set(spec.data.flatMap(Object.keys))].filter(
    (field) => spec.fields?.[field]?.role !== 'identity',
  );
}
/** Axis choices describe the plotted observations; source-table views stay raw. */
export function encodingRows(spec: SupportedSpec): DataRow[] {
  return !('type' in spec) && spec.transform?.length
    ? runTransforms(spec.data, spec.transform)
    : spec.data;
}

/** Available fields after the chart's transforms. */
export function encodingFields(spec: SupportedSpec): string[] {
  return visibleFields({ ...spec, data: encodingRows(spec) });
}

/** Encodes a field, retaining its settings when the channel already uses it. */
export function fieldChannel(
  spec: SupportedSpec,
  field: string,
  previous?: EncodingChannel,
): EncodingChannel {
  const type = fieldType(encodingRows(spec), field, spec.fields);
  const encodingType =
    type === 'number' ? 'quantitative' : type === 'date' ? 'temporal' : 'nominal';
  // Keep intentional formats and titles when the field is unchanged; a different
  // field has different meaning and gets neutral defaults until the author tunes it.
  return previous?.field === field ? previous : { field, type: encodingType };
}

/** Fields assigned to the axes, series and interval endpoint, with empty strings for unset roles. */
export interface CompositionRoles {
  x: string;
  y: string;
  series: string;
  end: string;
}

/** The chart's current roles, or the first two available fields for a map or table. */
export function defaultRoles(spec: SupportedSpec): CompositionRoles {
  const chart = chartOf(spec);
  if (!chart) {
    const [x = '', y = ''] = encodingFields(spec);
    return { x, y, series: '', end: '' };
  }
  const { color, x, y, x2 } = chart.encoding;
  return {
    x: x?.field ?? '',
    y: y?.field ?? '',
    series: color && 'field' in color ? (color.field ?? '') : '',
    end: x2?.field ?? '',
  };
}

/** A composition cannot use the selected fields or observations. */
export class CompositionError extends Error {
  override name = 'CompositionError';
}

/**
 * Builds the selected composition from the current data and document settings.
 * @throws {CompositionError} When the fields or observations cannot make the composition.
 */
export function compose(
  spec: SupportedSpec,
  kind: Composition,
  roles: CompositionRoles,
): SupportedSpec {
  const previous = chartOf(spec);
  const key =
    previous?.encoding.key?.field ??
    tableOf(spec)?.rowKey ??
    Object.keys(spec.fields ?? {}).find((field) => spec.fields?.[field]?.role === 'identity');
  if (kind === 'table') return composeTable(spec, key);

  return {
    ...compositionSettings(spec),
    mark: kind,
    encoding: composeEncoding(spec, kind, roles, key),
    ...(previous?.transform ? { transform: previous.transform } : {}),
    responsive: { preserveEnd: true, labelSummary: true },
  } as ChartSpec;
}

function compositionSettings(spec: SupportedSpec) {
  return {
    data: spec.data,
    fields: spec.fields,
    chrome: spec.chrome,
    theme: spec.theme,
    watermark: spec.watermark,
    animation: spec.animation,
  };
}

function composeTable(spec: SupportedSpec, rowKey: string | undefined): TableSpec {
  return {
    ...compositionSettings(spec),
    type: 'table',
    rowKey,
    mobileLayout: 'priority',
    search: true,
    pagination: { pageSize: 10 },
    columns: visibleFields(spec).map((field, index) => ({
      key: field,
      label: field,
      sortable: true,
      priority: index < 2 ? 1 : 2,
    })),
  };
}

function composeEncoding(
  spec: SupportedSpec,
  kind: Exclude<Composition, 'table'>,
  roles: CompositionRoles,
  key: string | undefined,
): Encoding {
  const fields = encodingFields(spec);
  if (!fields.includes(roles.x) || (kind !== 'histogram' && !fields.includes(roles.y)))
    throw new CompositionError('Choose fields for both axes before applying the composition.');
  const previous = chartOf(spec);
  const encoding: Encoding = {
    x: fieldChannel(spec, roles.x, previous?.encoding.x),
    ...(kind === 'histogram' ? {} : { y: fieldChannel(spec, roles.y, previous?.encoding.y) }),
    ...(key ? { key: { field: key, type: 'nominal' as const } } : {}),
  };
  if ((kind === 'line' || kind === 'area') && encoding.x && encoding.x.type !== 'temporal')
    encoding.x = { ...encoding.x, type: 'ordinal' };
  assertCompositionAxes(kind, encoding);
  if (roles.series) {
    if (!fields.includes(roles.series))
      throw new CompositionError('Choose an available series field.');
    const existing = previous?.encoding.color;
    encoding.color =
      existing && 'field' in existing && existing.field === roles.series
        ? existing
        : { field: roles.series, type: 'nominal' };
  }
  if (kind === 'range') encoding.x2 = intervalEndpoint(spec, fields, roles.end, encoding);

  assertCompositionObservations(kind, encoding, encodingRows(spec));
  if (kind === 'bar' && roles.series) {
    const measure = encoding.x?.type === 'quantitative' ? 'x' : 'y';
    encoding[measure] = { ...encoding[measure]!, stack: null };
  }
  return encoding;
}

function assertCompositionAxes(kind: Composition, { x, y }: Encoding): void {
  const numericX = x?.type === 'quantitative';
  const numericY = y?.type === 'quantitative';
  if ((kind === 'bar' || kind === 'lollipop') && numericX && numericY)
    throw new CompositionError(
      'Bars need a category axis. Choose a category field or use Scatter for two numeric measures.',
    );
  if (kind === 'histogram' && !numericX)
    throw new CompositionError('Histograms require a numeric X field.');
  if (kind === 'point' && (!numericX || !numericY))
    throw new CompositionError('Scatter plots require two numeric fields.');
  if (['bar', 'line', 'area', 'lollipop'].includes(kind) && !numericX && !numericY)
    throw new CompositionError('Choose at least one numeric measure.');
}

function intervalEndpoint(
  spec: SupportedSpec,
  fields: string[],
  field: string,
  { x, y }: Encoding,
): EncodingChannel {
  if (!fields.includes(field) || fieldType(encodingRows(spec), field, spec.fields) !== 'number')
    throw new CompositionError('Choose a numeric interval endpoint.');
  if (x?.type !== 'quantitative' || !['nominal', 'ordinal'].includes(y?.type ?? ''))
    throw new CompositionError(
      'Intervals require a numeric X (start) field and a category Y field.',
    );
  return { field, type: 'quantitative' };
}

/**
 * Checks that a categorical mark represents its observations without aggregation.
 * @throws {CompositionError} When Lollipop has incompatible axes or observations repeat a category and series.
 */
export function assertCompositionObservations(
  kind: string,
  encoding: Encoding,
  observations: DataRow[],
): void {
  if (
    kind === 'lollipop' &&
    (encoding.x?.type !== 'quantitative' ||
      !['nominal', 'ordinal'].includes(encoding.y?.type ?? ''))
  )
    throw new CompositionError('Lollipops require a numeric X field and a category Y field.');
  const color = encoding.color;
  const series =
    kind !== 'arc' &&
    color &&
    'field' in color &&
    (color.type === 'nominal' ||
      color.type === 'ordinal' ||
      (kind === 'point' && color.type === 'temporal'))
      ? color.field
      : undefined;
  const facet = encoding.facet ?? encoding.row ?? encoding.column;
  const categoryField = observationCategory(kind, encoding);
  if (categoryField) {
    const identities = observations.map((row) =>
      JSON.stringify([
        row[categoryField],
        facet ? row[facet.field] : null,
        kind === 'range' ? null : series ? row[series] : null,
      ]),
    );
    if (new Set(identities).size !== identities.length)
      throw new CompositionError(
        'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
      );
  }
}

function observationCategory(kind: string, encoding: Encoding): string | undefined {
  if (kind === 'arc')
    return encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;
  if (kind === 'point')
    return [encoding.x, encoding.y].find((axis) =>
      ['nominal', 'ordinal'].includes(axis?.type ?? ''),
    )?.field;
  if (kind === 'bar' || kind === 'range')
    return encoding.x?.type === 'quantitative' ? encoding.y?.field : encoding.x?.field;
  if (kind === 'line' || kind === 'area') return encoding.x?.field;
  if (kind === 'lollipop') return encoding.y?.field;
  return undefined;
}
