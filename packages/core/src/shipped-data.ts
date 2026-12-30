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
import { channelColumns, tooltipColumns } from './channel-columns';
import { REGION_KEY_FIELD } from './geography/types';
import type { StudioProject } from './project';
import { transformReads, transformWrites } from './recipe/transforms';
import { mapColumns, placeColumnsOf, publishedRows, regionKeysOf } from './shipped-map-columns';
import type { SupportedSpec } from './spec-kind';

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
  /** Source values present under another heading in the prepared rows. */
  folded?: { value: string; sources: string[] }[];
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

function specColumns(spec: SupportedSpec, drawnOnly: boolean): string[] {
  if ('type' in spec)
    return spec.type === 'table' ? tableColumns(spec, drawnOnly) : mapColumns(spec, drawnOnly);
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

function projectRows(rows: DataRow[], columns: string[]): DataRow[] {
  // The CSV writer reads its headers from the first row, including empty cells.
  return rows.map((row) =>
    Object.fromEntries(
      columns.map((field) => [field, Object.hasOwn(row, field) ? row[field] : undefined]),
    ),
  );
}

/** Follow stack values through later stacks, including filters on the series name. */
function foldedColumns(project: StudioProject, rows: DataRow[], prepared: string[]) {
  const sources = new Map<string, string[]>();
  for (const step of project.recipe) {
    if (step.kind !== 'stack') continue;
    const names = new Set(rows.map((row) => row[step.key]));
    const columns = step.columns
      .filter((name) => !prepared.includes(step.key) || names.has(name))
      .flatMap((name) => sources.get(name) ?? [name]);
    for (const name of step.columns) sources.delete(name);
    if (columns.length) sources.set(step.value, columns);
  }
  return Array.from(sources, ([value, sources]) => ({ value, sources })).filter(({ value }) =>
    prepared.includes(value),
  );
}

/** The columns and rows `project`'s published-data policy ships, and the columns it withholds. */
export function shippedData(project: StudioProject): ShippedData {
  const { spec, published, source, sourceFields, sourceKey } = project;
  // A matched map reads its place columns, and a reader needs them to place its values.
  const chart = new Set([...chartColumns(spec), ...placeColumnsOf(project)]);
  const specKey = keyColumn(spec);
  const drawn = specKey || sourceKey ? new Set(specColumns(spec, true)) : undefined;
  const rows = publishedRows(project);
  const regionKeys = regionKeysOf(spec, rows);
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
  const folded = foldedColumns(project, rows, prepared);
  for (const { value, sources } of folded)
    if (shipped.has(value) || published?.getTheData?.includes(value))
      for (const name of sources) shipped.add(name);
  const withheld = [...new Set([...prepared, ...source.flatMap(Object.keys)])].filter(
    (field) => visibleColumn(field) && !shipped.has(field),
  );
  const getColumns = published?.getTheData;
  const getSelected = new Set(getColumns);
  const getTheData = prepared.filter((field) => getSelected.has(field));
  return {
    columns,
    offerableColumns: prepared,
    rows: projectRows(rows, columns),
    withheld,
    ...(folded.length && { folded }),
    getTheData: getTheData.length
      ? { columns: getTheData, rows: projectRows(rows, getTheData) }
      : null,
    ...(regionKeys ? { regionKeys } : {}),
  };
}

/** "Rate column" or "Year, Region and Rate columns", for sentences that name columns. */
export function columnPhrase(columns: readonly string[]): string {
  if (columns.length === 1) return `${columns[0]} column`;
  return `${columns.slice(0, -1).join(', ')} and ${columns.at(-1)} columns`;
}

/** Explain which columns supply the values under each selected heading. */
export function foldedSentence({ folded }: ShippedData, columns: string[]): string {
  return (folded ?? [])
    .filter(({ value }) => columns.includes(value))
    .map(
      ({ value, sources }) =>
        ` ${value} includes values from ${new Intl.ListFormat('en-GB').format(sources)}.`,
    )
    .join('');
}

/** "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." */
export function publishedSentence(data: ShippedData): {
  lead: string;
  text: string;
} {
  const { columns, rows, withheld, getTheData } = data;
  const leaves = columns.length ? `the ${columnPhrase(columns)}` : 'no columns';
  const rowCount = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;
  const offered = getTheData?.columns.filter((column) => !columns.includes(column)) ?? [];
  const staying = withheld.filter((column) => !getTheData?.columns.includes(column));
  const stays = staying.length
    ? ` The ${columnPhrase(staying)} ${staying.length === 1 ? 'stays' : 'stay'} in this project.`
    : '';
  const also = offered.length ? ` Get the data also offers the ${columnPhrase(offered)}.` : '';
  return {
    lead: 'What leaves with the chart:',
    text: `${leaves}, ${rowCount}.${foldedSentence(data, columns)}${stays}${also}${foldedSentence(data, offered)}`,
  };
}
