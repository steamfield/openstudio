/** Pure helpers for the Data grid: its columns, paging, and reading an edited cell in its column's format. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '../../core/document';
import type { StudioProject } from '../../core/project';
import { cellText, columnFormat, readCell } from '../../core/reading/cells';
import type { ColumnFormat } from '../../core/reading/types';
import type { GridColumn } from './grid/types';

const PAGE_SIZE = 20;

/** The grid's columns in first-seen order across sparse rows, without identity fields. */
export function gridColumns(data: DataRow[], fields?: Record<string, FieldMetadata>): string[] {
  return [...new Set(data.flatMap(Object.keys))].filter(
    (key) => fields?.[key]?.role !== 'identity',
  );
}

/**
 * The columns the Data grid shows for a project's source, in first-seen order without identity
 * fields, each with its type, stored reading format and hidden flag from the project's `columns`.
 * @throws Never.
 */
export function sourceGridColumns({
  source,
  sourceFields,
  columns,
}: Pick<StudioProject, 'source' | 'sourceFields' | 'columns'>): GridColumn[] {
  return gridColumns(source, sourceFields).map((key) => {
    const meta = columns?.[key];
    const column: GridColumn = {
      key,
      label: key,
      type: fieldType(source, key, sourceFields),
      hidden: meta?.hidden === true,
    };
    return meta?.format ? { ...column, format: meta.format } : column;
  });
}

/** The first row index of `page` with pages of `size` (20), clamped to the available pages. */
export function pageStart(page: number, length: number, size = PAGE_SIZE): number {
  return Math.max(0, Math.min(page, Math.ceil(length / size) - 1)) * size;
}

/** The page's range, such as "21–30 of 30", or "0–0 of 0" with no rows. */
export function pageLabel(start: number, length: number, size = PAGE_SIZE): string {
  return `${length ? start + 1 : 0}–${Math.min(start + size, length)} of ${length}`;
}

/** A grid column as a cell edit reads it: its name, field type and stored reading format. */
export interface EditedColumn {
  name: string;
  type: FieldType;
  /** The format stored in `project.columns`; absent means today's strict reading. */
  format?: ColumnFormat;
}

/**
 * The value to store for `text` typed into a cell that holds `value`, read in the column's
 * format. Gives `{ changed: false }` when the text is what the cell already shows
 * (`cellText(value, column.format)`) or reads as the value it already holds.
 * @throws CellReadError when the text does not read in the column's format, with the cell
 * sentence such as "“abc” is not a number in Rate (1.234,5). Correct the value or read Rate as text."
 */
export function editedCell(
  value: unknown,
  text: string,
  column: EditedColumn,
): { changed: false } | { changed: true; value: number | string | null } {
  if (text === cellText(value, column.format)) return { changed: false };
  const next = readCell(text, columnFormat(column.type, column.format), column.name);
  return Object.is(next, value) ? { changed: false } : { changed: true, value: next };
}
