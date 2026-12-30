/**
 * Pure helpers for the Data grid: its columns, the text and name of a cell, which grid action a
 * key press asks for, paging, and reading an edited cell in its column's format.
 */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '@openstudio/core/document';
import type { StudioProject } from '@openstudio/core/project';
import { cellText, columnFormat, editFormat, readCell } from '@openstudio/core/reading/cells';
import type { ColumnFormat } from '@openstudio/core/reading/types';
import { sourceColumnKeys } from '../../editor/state/source-data';
import type { NavigationKey } from './grid/selection';
import type { CellAddress, GridColumn } from './grid/types';

const PAGE_SIZE = 20;

const NAVIGATION_KEYS: ReadonlySet<string> = new Set<NavigationKey>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

function isNavigationKey(key: string): key is NavigationKey {
  return NAVIGATION_KEYS.has(key);
}

/** The cell's accessible name, which its editor shares: "Rate, row 6". */
export function cellName(column: GridColumn, row: number): string {
  return `${column.label}, row ${row + 1}`;
}

/** The text a cell shows, copies and starts its editor with; a list value shows as JSON. */
export function shownText(row: DataRow, column: GridColumn): string {
  const value = row[column.key];
  return Array.isArray(value) ? JSON.stringify(value) : cellText(value, column.format);
}

/** Whether the value in `row` can be edited as text in the grid. */
export function isEditable(row: DataRow, column: GridColumn): boolean {
  return !Array.isArray(row[column.key]);
}

/**
 * The view address of a data cell element (`data-row`, `data-column`), or null for anything else,
 * such as the row header or a column the grid no longer shows.
 * @throws Never.
 */
export function cellAddress(
  element: Element | null,
  columns: readonly GridColumn[],
): CellAddress | null {
  const cell = element?.closest<HTMLElement>('[role="gridcell"][data-column]');
  if (!cell) return null;
  const column = columns.findIndex(({ key }) => key === cell.dataset.column);
  return column < 0 ? null : { row: Number(cell.dataset.row), column };
}

/** What a key press on a data cell asks the grid to do. */
export type GridKeyAction =
  | { kind: 'move'; key: NavigationKey; extend: boolean }
  | { kind: 'selectAll' }
  | { kind: 'clear' }
  | { kind: 'edit'; typed?: string };

/** The parts of a keyboard event the grid reads. */
type KeyPress = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/**
 * The grid action for a key press on a data cell, or null to leave the key to the browser and
 * React Aria. Tab and Shift+Tab move right and left; `tabLeavesGrid` tells whether there is no
 * cell that way, in which case Tab moves focus out of the grid as usual.
 * @throws Never.
 */
export function gridKeyAction(press: KeyPress, tabLeavesGrid: boolean): GridKeyAction | null {
  const { key, shiftKey, ctrlKey, metaKey, altKey } = press;
  const command = ctrlKey || metaKey;
  if (command && !altKey && key.toLowerCase() === 'a') return { kind: 'selectAll' };
  if (command || altKey) return null;
  if (isNavigationKey(key)) return { kind: 'move', key, extend: shiftKey };
  if (key === 'Tab')
    return tabLeavesGrid
      ? null
      : { kind: 'move', key: shiftKey ? 'ArrowLeft' : 'ArrowRight', extend: false };
  if (key === 'Delete' || key === 'Backspace') return { kind: 'clear' };
  if (key === 'Enter' || key === 'F2') return { kind: 'edit' };
  return key.length === 1 ? { kind: 'edit', typed: key } : null;
}

/** The grid's columns in first-seen order across sparse rows, without identity fields. */
export function gridColumns(data: DataRow[], fields?: Record<string, FieldMetadata>): string[] {
  return sourceColumnKeys(data, fields);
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
 * sentence such as "“abc” isn't a number. Rate reads numbers like 1.234,5."
 */
export function editedCell(
  value: unknown,
  text: string,
  column: EditedColumn,
): { changed: false } | { changed: true; value: number | string | null } {
  if (text === cellText(value, column.format)) return { changed: false };
  const next = readCell(
    text,
    editFormat(text, columnFormat(column.type, column.format)),
    column.name,
  );
  return Object.is(next, value) ? { changed: false } : { changed: true, value: next };
}
