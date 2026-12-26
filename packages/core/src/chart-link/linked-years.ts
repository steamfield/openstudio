/** Gives years in a linked table the same reading as years in pasted data. */

import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { isDateFormat } from '../date-format';
import type { ColumnarResult } from '../opendata/columnar';
import type { StudioProject } from '../project';
import { readValue } from '../reading/cells';
import { isYearHeading, readDate } from '../reading/dates';
import { readColumn } from '../reading/detect';
import { tableOf } from '../spec-kind';

const YEAR_FORMAT = { type: 'date', date: 'YYYY' } as const;

function hasNumericDisplay(column: TableSpec['columns'][number]): boolean {
  return Boolean(
    column.type === 'quantitative' ||
      (column.format && !isDateFormat(column.format)) ||
      column.heatmap ||
      column.bar ||
      column.sparkline ||
      column.delta ||
      column.total,
  );
}

/** Whether the author said what the column holds, which a guess from its name must not override. */
function isDescribed(field: NonNullable<TableSpec['fields']>[string]): boolean {
  return Boolean(
    field.type ||
      field.role === 'identity' ||
      field.representation ||
      field.unit ||
      field.measure ||
      field.interval,
  );
}

function authoredFields(table: TableSpec): Set<string> {
  const excluded = new Set(table.columns.filter(hasNumericDisplay).map((column) => column.key));
  if (table.rowKey !== undefined) excluded.add(table.rowKey);
  for (const [key, field] of Object.entries(table.fields ?? {})) {
    if (isDescribed(field)) excluded.add(key);
  }
  return excluded;
}

/** Collect only cells present in the link, so sparse tables stay sparse. */
function yearFields(table: TableSpec): Set<string> {
  const excluded = authoredFields(table);
  const values = new Map<string, string[]>();
  for (const row of table.data) {
    for (const [key, value] of Object.entries(row)) {
      if (excluded.has(key) || value === null) continue;
      if (typeof value !== 'string' && !Number.isFinite(value)) {
        excluded.add(key);
        values.delete(key);
        continue;
      }
      const cells = values.get(key) ?? [];
      cells.push(String(value));
      values.set(key, cells);
    }
  }

  const years = new Set<string>();
  for (const [key, cells] of values) {
    const { format } = readColumn(key, cells);
    if (format.type === 'date' && format.date === 'YYYY') years.add(key);
  }
  return years;
}

function readYears(row: DataRow, years: Set<string>): DataRow {
  const copy = { ...row };
  for (const key of Object.keys(row)) {
    if (years.has(key)) copy[key] = readValue(String(row[key] ?? ''), YEAR_FORMAT);
  }
  return copy;
}

/** Reads untyped years in a freshly parsed link, keeping the original project if none qualify. */
export function withLinkedYears(project: StudioProject): StudioProject {
  const table = tableOf(project.spec);
  if (!table || 'transform' in table) return project;
  const years = yearFields(table);
  if (!years.size) return project;

  const data = table.data.map((row) => readYears(row, years));
  const fields = { ...table.fields };
  const columns = { ...project.columns };
  for (const key of years) {
    fields[key] = { ...fields[key], type: 'date' };
    columns[key] = { format: YEAR_FORMAT, importedAs: key };
  }
  return {
    ...project,
    spec: { ...table, data, fields },
    source: data,
    sourceFields: fields,
    columns,
  };
}

function isYearOrMissing(value: unknown): boolean {
  return (
    value == null ||
    value === '' ||
    (typeof value === 'number' && readDate(String(value), 'YYYY') !== null)
  );
}

/** Sends calendar years through the text reader used by keyed rows, preserving declared date validation. */
export function withIntegerYears(query: ColumnarResult): ColumnarResult {
  const candidates = query.columns.flatMap((heading, index) =>
    isYearHeading(heading) &&
    !/^(date|timestamp)/i.test(query.types?.[index] ?? '') &&
    query.rows.every((row) => isYearOrMissing(row[index]))
      ? [index]
      : [],
  );
  if (!candidates.length) return query;
  const rows = query.rows.map((row) => {
    const copy = [...row];
    for (const index of candidates) if (row[index] != null) copy[index] = String(row[index]);
    return copy;
  });
  return { ...query, rows };
}
