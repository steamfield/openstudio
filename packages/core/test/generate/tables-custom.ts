/** Exact spreadsheet pins for tests whose column names and cell values are part of the behavior. */
import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import type { ColumnAssignment } from '../../src/chart-types/types';
import { importDelimited } from '../../src/document';
import type { GeneratedTable, TableText } from './table-core';

export interface DataTableOptions {
  /** Column order; otherwise the first occurrence of each row key determines it. */
  columns?: readonly string[];
  roles?: ColumnAssignment;
  text?: Partial<TableText>;
}

/** Column names in first-seen order, including columns absent from the first row. */
function columnsOf(rows: readonly DataRow[]): string[] {
  return [...new Set(rows.flatMap(Object.keys))];
}

/**
 * Writes pinned rows as a spreadsheet and reads them with the real importer. Formatting such as
 * percent strings stays in CSV; `rows` contains the numbers/nulls a paste reads from it. This
 * path needs no Faker or generated data that the pins would discard.
 */
export function dataTable(
  rows: readonly DataRow[],
  options: DataTableOptions = {},
): GeneratedTable {
  const columns = [...(options.columns ?? columnsOf(rows))];
  const csv = csvFormat([...rows], columns);
  const imported = importDelimited(csv);
  return {
    kind: 'custom',
    columns,
    rows: imported.rows.map(({ [imported.key]: _id, ...row }) => row),
    csv,
    roles: structuredClone(options.roles ?? {}),
    text: {
      title: 'What does your data show?',
      subtitle: '',
      source: '',
      note: '',
      byline: '',
      ...options.text,
    },
  };
}

/**
 * A plain imported table spec, with columns inferred unless their authored settings are pinned.
 * Rich cells and numeric-looking text stay exactly as supplied; use `dataTable` for CSV reading.
 */
export function tableSpec(
  data: readonly DataRow[],
  pins: Omit<Partial<TableSpec>, 'type' | 'data'> = {},
): TableSpec {
  return structuredClone({
    type: 'table',
    data: [...data],
    columns: columnsOf(data).map((key) => ({ key })),
    ...pins,
  });
}
