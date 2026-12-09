/** Resolves the columns and prepared rows that leave with a published chart. */

import {
  type ChartSpec,
  type DataRow,
  inferFieldType,
  isAxislessMark,
  MARK_ENCODING_RULES,
  resolveMarkType,
  type TableSpec,
} from '@opendata-ai/openchart-core';
import { keyedOnRegions, pointsShareMapRows } from './geography/predicates';
import { REGION_KEY_FIELD } from './geography/types';
import type { StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import { transformReads, transformWrites } from './recipe/transforms';
import { mapOf, type SupportedSpec } from './spec-kind';

/** What leaves with a published chart, and what stays in the project. */
export interface ShippedData {
  /** Shipped columns, in prepared-row order. */
  columns: string[];
  /** Prepared visible columns that can be offered for download, in row order. */
  offerableColumns: string[];
  /** The prepared rows projected onto `columns`. Identity fields never ship. */
  rows: DataRow[];
  /** Prepared or source columns that stay in the project. */
  withheld: string[];
  /** The "Get the data" table, or null when it is off. */
  getTheData: { columns: string[]; rows: DataRow[] } | null;
  /**
   * Each shipped row's matched feature id, parallel to `rows`. Present only for a map keyed on
   * `Region id`.
   */
  regionKeys?: (string | null)[];
}

const ANGULAR_MARKS = new Set(['arc', 'waffle', 'parliament']);
const ENDPOINT_LABEL_MARKS = new Set(['line', 'area', 'bar']);
const FACET_CHANNELS = new Set(['facet', 'row', 'column']);

function predicateColumns(predicate: unknown): string[] {
  if (!isPlainObject(predicate)) return [];
  if (typeof predicate.field === 'string') return [predicate.field];
  if (Array.isArray(predicate.and)) return predicate.and.flatMap(predicateColumns);
  if (Array.isArray(predicate.or)) return predicate.or.flatMap(predicateColumns);
  return predicateColumns(predicate.not);
}

function conditionColumns(condition: unknown, drawnOnly: boolean): string[] {
  if (!isPlainObject(condition)) return [];
  const inputs = predicateColumns(condition.test);
  const fields = drawnOnly ? [] : inputs;
  if (inputs.length && typeof condition.field === 'string') fields.push(condition.field);
  return fields;
}

function channelColumns(channel: unknown, drawnOnly: boolean): string[] {
  if (!isPlainObject(channel)) return [];
  const { condition, field, sort } = channel;
  if (condition !== undefined)
    return (Array.isArray(condition) ? condition : [condition]).flatMap((entry) =>
      conditionColumns(entry, drawnOnly),
    );
  if (typeof field !== 'string') return [];
  return !drawnOnly && isPlainObject(sort) && typeof sort.field === 'string'
    ? [field, sort.field]
    : [field];
}

function tooltipColumns(tooltip: unknown, drawnOnly: boolean): string[] {
  return (Array.isArray(tooltip) ? tooltip : [tooltip]).flatMap((channel) =>
    channelColumns(channel, drawnOnly),
  );
}

function tableColumns(spec: TableSpec, drawnOnly: boolean): string[] {
  const fields = spec.columns.flatMap(({ key, heatmap, sparkline }) => [
    key,
    heatmap?.colorByField,
    sparkline?.valuesField,
  ]);
  if (!drawnOnly) fields.push(spec.sort?.column);
  return fields.filter((field) => field !== undefined);
}

function labelColumns(spec: ChartSpec): string[] {
  const mark = resolveMarkType(spec.mark);
  const y = spec.encoding.y;
  const overrides = Object.values(spec.overrides ?? {});
  const fields: Array<string | undefined> = [];
  if (!isAxislessMark(mark) && typeof y?.field === 'string') {
    const axes = [y.axis, ...overrides.map((override) => override?.encoding?.y?.axis)];
    const labels = axes.flatMap((axis) =>
      axis && !axis.values && typeof axis.labelField === 'string' ? [axis.labelField] : [],
    );
    if (labels.length) {
      const type = y.type || inferFieldType(spec.data, y.field);
      if (type === 'nominal' || type === 'ordinal') fields.push(...labels);
    }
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

function chartEncodingColumns(spec: ChartSpec, drawnOnly: boolean): string[] {
  const mark = resolveMarkType(spec.mark);
  const rules = MARK_ENCODING_RULES[mark];
  const angular = ANGULAR_MARKS.has(mark) && typeof spec.encoding.theta?.field === 'string';
  return Object.entries(spec.encoding).flatMap(([name, channel]) => {
    if (name === 'y' && angular) return [];
    if (name === 'tooltip') return tooltipColumns(channel, drawnOnly);
    // Facets and text rotation are read by the compiler outside the mark's encoding rules.
    if (
      Object.hasOwn(rules, name) ||
      FACET_CHANNELS.has(name) ||
      (name === 'angle' && mark === 'text')
    )
      return channelColumns(channel, drawnOnly);
    return [];
  });
}

function chartSourceColumns(spec: ChartSpec, drawnOnly: boolean): string[] {
  const encoded = chartEncodingColumns(spec, drawnOnly);
  const derived = new Set<string>();
  const inputs = new Set<string>();
  for (const transform of spec.transform ?? []) {
    for (const field of transformReads(transform, 'transform')
      .filter(({ used }) => used)
      .map(({ field }) => field)) {
      if (!derived.has(field)) inputs.add(field);
    }
    for (const field of transformWrites(transform).map(({ name }) => name)) derived.add(field);
  }
  // A transform can overwrite a same-named source column before encodings read it.
  const columns = [...encoded, ...labelColumns(spec)].filter((field) => !derived.has(field));
  return drawnOnly ? columns : [...columns, ...inputs];
}

/**
 * The columns a symbol map's points read from the map's own rows: where they stand, their size,
 * color, shape, labels, tooltip and the key that names each point. A layer with rows of its own reads none of the map's; points on
 * regions stand on `Region id`, which prepare writes.
 */
function sharedPointColumns(spec: SupportedSpec, drawnOnly: boolean): string[] {
  const points = mapOf(spec)?.points;
  if (!points || !pointsShareMapRows(spec)) return [];
  const { longitude, latitude, size, color, shape, text, tooltip, key } = points;
  return [
    ...[longitude, latitude, size, color, shape, text, drawnOnly ? undefined : key].flatMap(
      (channel) => channelColumns(channel, drawnOnly),
    ),
    ...tooltipColumns(tooltip, drawnOnly),
  ];
}

function specColumns(spec: SupportedSpec, drawnOnly: boolean): string[] {
  if ('type' in spec) {
    if (spec.type === 'table') return tableColumns(spec, drawnOnly);
    // Map joins use the chart's rows, and so do a symbol map's points.
    const { key, color, text, textPriority, time, tooltip } = spec.encoding;
    return [
      ...[drawnOnly ? undefined : key, color, text, textPriority, time].flatMap((channel) =>
        channelColumns(channel, drawnOnly),
      ),
      ...tooltipColumns(tooltip, drawnOnly),
      ...sharedPointColumns(spec, drawnOnly),
    ];
  }
  return chartSourceColumns(spec, drawnOnly);
}

/** The fields the spec reads through encodings, table columns, map joins, and transforms. */
export function chartColumns(spec: SupportedSpec): string[] {
  return [...new Set(specColumns(spec, false))].filter(
    (field) => spec.fields?.[field]?.role !== 'identity',
  );
}

function keyColumn(spec: SupportedSpec): string | undefined {
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

/**
 * Each prepared row's `Region id`, in row order, for a map keyed on it; undefined for anything
 * else. The keys come from `spec.data`, the same filtered rows that ship.
 */
function regionKeysOf(spec: SupportedSpec): (string | null)[] | undefined {
  if (!keyedOnRegions(spec)) return undefined;
  return spec.data.map((row) => {
    const key = row[REGION_KEY_FIELD];
    return typeof key === 'string' ? key : null;
  });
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
  const specKey = keyColumn(spec);
  const drawn = specKey || sourceKey ? new Set(specColumns(spec, true)) : undefined;
  const regionKeys = regionKeysOf(spec);
  // A matched map's keys travel only in `regionKeys`; `keyColumn` does not cover a map's key.
  const visibleColumn = (field: string) =>
    !(regionKeys && field === REGION_KEY_FIELD) &&
    spec.fields?.[field]?.role !== 'identity' &&
    sourceFields?.[field]?.role !== 'identity' &&
    ((field !== specKey && field !== sourceKey) || drawn?.has(field));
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
    offerableColumns: prepared,
    rows: projectRows(spec.data, columns),
    withheld,
    getTheData: getTheData.length
      ? { columns: getTheData, rows: projectRows(spec.data, getTheData) }
      : null,
    ...(regionKeys ? { regionKeys } : {}),
  };
}

/** "Rate column" or "Year, Region and Rate columns", for sentences that name columns. */
export function columnPhrase(columns: readonly string[]): string {
  if (columns.length === 1) return `${columns[0]} column`;
  return `${columns.slice(0, -1).join(', ')} and ${columns.at(-1)} columns`;
}

/** "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." */
export function publishedSentence({ columns, rows, withheld, getTheData }: ShippedData): {
  lead: string;
  text: string;
} {
  const leaves = columns.length ? `the ${columnPhrase(columns)}` : 'no columns';
  const rowCount = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
  const offered = getTheData?.columns.filter((column) => !columns.includes(column)) ?? [];
  const staying = withheld.filter((column) => !getTheData?.columns.includes(column));
  const stays = staying.length
    ? ` The ${columnPhrase(staying)} ${staying.length === 1 ? 'stays' : 'stay'} in this project.`
    : '';
  const also = offered.length ? ` Get the data also offers the ${columnPhrase(offered)}.` : '';
  return { lead: 'What leaves with the chart:', text: `${leaves}, ${rowCount}.${stays}${also}` };
}
