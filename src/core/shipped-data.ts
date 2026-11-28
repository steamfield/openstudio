/** Resolves the columns and prepared rows that leave with a published chart. */

import {
  type AggregateOp,
  type ChartSpec,
  type DataRow,
  type Encoding,
  type FilterPredicate,
  resolveMarkType,
  type TableSpec,
  type Transform,
} from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import type { SupportedSpec } from './spec-kind';

/** What leaves with a published chart, and what stays in the project. */
export interface ShippedData {
  /** Shipped columns, in prepared-row order. */
  columns: string[];
  /** The prepared rows projected onto `columns`. Identity fields never ship. */
  rows: DataRow[];
  /** Prepared or source columns that stay in the project. */
  withheld: string[];
  /** The "Get the data" table, or null when it is off. */
  getTheData: { columns: string[]; rows: DataRow[] } | null;
}

type Channel = Encoding[keyof Encoding];

const ANGULAR_MARKS = new Set(['arc', 'waffle', 'parliament']);
const ENDPOINT_LABEL_MARKS = new Set(['line', 'area', 'bar']);

function predicateColumns(predicate: FilterPredicate): string[] {
  if ('field' in predicate) return [predicate.field];
  if ('not' in predicate) return predicateColumns(predicate.not);
  return ('and' in predicate ? predicate.and : predicate.or).flatMap(predicateColumns);
}

function channelColumns(channel: Channel): string[] {
  if (!channel) return [];
  if (Array.isArray(channel)) return channel.flatMap(channelColumns);
  if ('condition' in channel) {
    const conditions = Array.isArray(channel.condition) ? channel.condition : [channel.condition];
    return conditions.flatMap(({ field, test }) => [
      ...(field === undefined ? [] : [field]),
      ...predicateColumns(test),
    ]);
  }
  if (!('field' in channel)) return [];
  const sort = 'sort' in channel ? channel.sort : null;
  return sort && typeof sort === 'object' && 'field' in sort
    ? [channel.field, sort.field]
    : [channel.field];
}

function summaryInputs(operations: { op: AggregateOp; field: string }[]): string[] {
  return operations.filter(({ op }) => op !== 'count').map(({ field }) => field);
}

function transformInputs(transform: Transform): string[] {
  if ('filter' in transform) return predicateColumns(transform.filter);
  if ('calculate' in transform) {
    const { field, field2 } = transform.calculate;
    return field2 === undefined ? [field] : [field, field2];
  }
  if ('bin' in transform || 'timeUnit' in transform) return [transform.field];
  if ('fold' in transform) return transform.fold;

  const groupby = transform.groupby ?? [];
  if ('density' in transform) return [transform.density, ...groupby];
  if ('aggregate' in transform) return [...groupby, ...summaryInputs(transform.aggregate)];
  if ('joinaggregate' in transform) return [...groupby, ...summaryInputs(transform.joinaggregate)];
  return transform.window
    ? [
        ...groupby,
        ...transform.window.filter(({ op }) => op !== 'rank').map(({ field }) => field),
        ...transform.sort.map(({ field }) => field),
      ]
    : [];
}

function transformOutputs(transform: Transform): string[] {
  if ('fold' in transform) return transform.as ?? ['key', 'value'];
  if ('density' in transform) return transform.as ?? ['value', 'density'];
  if ('bin' in transform || 'timeUnit' in transform || 'calculate' in transform)
    return Array.isArray(transform.as) ? transform.as : [transform.as];
  if ('aggregate' in transform) return transform.aggregate.map(({ as }) => as);
  if ('joinaggregate' in transform) return transform.joinaggregate.map(({ as }) => as);
  if ('filter' in transform) return [];
  return transform.window?.map(({ as }) => as) ?? [];
}

function tableColumns(spec: TableSpec): string[] {
  const fields = spec.columns.flatMap(({ key, heatmap, sparkline }) => [
    key,
    heatmap?.colorByField,
    sparkline?.valuesField,
  ]);
  return [...fields, spec.sort?.column].filter((field) => field !== undefined);
}

function labelColumns(spec: ChartSpec): string[] {
  const mark = resolveMarkType(spec.mark);
  const y = spec.encoding.y;
  const overrides = Object.values(spec.overrides ?? {});
  const fields: Array<string | undefined> = [];
  if (y?.type === 'nominal' || y?.type === 'ordinal') {
    const axes = [y.axis, ...overrides.map((override) => override?.encoding?.y?.axis)];
    fields.push(...axes.map((axis) => (axis && !axis.values ? axis.labelField : undefined)));
  }
  if (ENDPOINT_LABEL_MARKS.has(mark)) {
    const labels = [spec.endpointLabels, ...overrides.map((override) => override?.endpointLabels)];
    fields.push(
      ...labels.map((label) =>
        label && typeof label === 'object' && label.show !== false ? label.valueField : undefined,
      ),
    );
  }
  return fields.filter((field) => field !== undefined);
}

function chartSourceColumns(spec: ChartSpec): string[] {
  const { key: _key, theta, y, ...channels } = spec.encoding;
  const vertical = ANGULAR_MARKS.has(resolveMarkType(spec.mark)) ? (theta ?? y) : y;
  const encoded = [vertical, ...Object.values(channels)].flatMap(channelColumns);
  const derived = new Set<string>();
  const inputs = new Set<string>();
  for (const transform of spec.transform ?? []) {
    for (const field of transformInputs(transform)) {
      if (!derived.has(field)) inputs.add(field);
    }
    for (const field of transformOutputs(transform)) derived.add(field);
  }
  // A transform can overwrite a same-named source column before encodings read it.
  return [...[...encoded, ...labelColumns(spec)].filter((field) => !derived.has(field)), ...inputs];
}

function specColumns(spec: SupportedSpec): string[] {
  if ('type' in spec) {
    if (spec.type === 'table') return tableColumns(spec);
    // Map joins use the chart's rows. Point layers have their own data.
    return Object.values(spec.encoding).flatMap(channelColumns);
  }
  return chartSourceColumns(spec);
}

/** The fields the spec reads through encodings, table columns, map joins, and transforms. */
export function chartColumns(spec: SupportedSpec): string[] {
  return [...new Set(specColumns(spec))].filter(
    (field) => spec.fields?.[field]?.role !== 'identity',
  );
}

function identityColumn(spec: SupportedSpec): string | undefined {
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

function projectRows(rows: DataRow[], columns: string[]): DataRow[] {
  // The CSV writer reads its headers from the first row, including empty cells.
  return rows.map((row) =>
    Object.fromEntries(
      columns.map((field) => [field, Object.hasOwn(row, field) ? row[field] : undefined]),
    ),
  );
}

/** The columns and rows `project`'s published-data policy ships, and the columns it withholds. */
export function shippedData(project: StudioProject): ShippedData {
  const { spec, published, source, sourceFields, sourceKey } = project;
  const chart = new Set(chartColumns(spec));
  const specKey = identityColumn(spec);
  // A field can serve as both an authored label and a key, as in the country ranking sample.
  const visibleColumn = (field: string) =>
    spec.fields?.[field]?.role !== 'identity' &&
    sourceFields?.[field]?.role !== 'identity' &&
    ((field !== specKey && field !== sourceKey) || chart.has(field));
  const prepared = [...new Set(spec.data.flatMap(Object.keys))].filter(visibleColumn);
  const policy = published?.columns ?? 'chart';
  const selected = policy === 'chart' ? chart : new Set(policy);
  const columns = prepared.filter((field) => selected.has(field));
  const shipped = new Set(columns);
  const withheld = [...new Set([...prepared, ...source.flatMap(Object.keys)])].filter(
    (field) => visibleColumn(field) && !shipped.has(field),
  );
  const getColumns = published?.getTheData;
  const getSelected = new Set(getColumns);
  const getTheData = prepared.filter((field) => getSelected.has(field));
  return {
    columns,
    rows: projectRows(spec.data, columns),
    withheld,
    getTheData: getColumns
      ? { columns: getTheData, rows: projectRows(spec.data, getTheData) }
      : null,
  };
}

function columnPhrase(columns: string[]): string {
  if (columns.length === 1) return `${columns[0]} column`;
  return `${columns.slice(0, -1).join(', ')} and ${columns.at(-1)} columns`;
}

/** "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." */
export function publishedSentence({ columns, rows, withheld }: ShippedData): {
  lead: string;
  text: string;
} {
  const leaves = columns.length ? `the ${columnPhrase(columns)}` : 'no columns';
  const rowCount = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
  const stays = withheld.length
    ? ` The ${columnPhrase(withheld)} ${withheld.length === 1 ? 'stays' : 'stay'} in this project.`
    : '';
  return { lead: 'What leaves with the chart:', text: `${leaves}, ${rowCount}.${stays}` };
}
