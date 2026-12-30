/**
 * `data.setCells`: writes a block of cell text into the source as one undo step. Each value is
 * read in its column's format, and one value that does not read refuses the whole block. A
 * block that runs past the last row adds rows with new identity values; one that runs past the
 * last column adds text columns named "Column N".
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { fieldType, MAX_IMPORT_ROWS, sameJson } from '../document';
import { lockedIdentityField, prepareProject, type StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import type { ColumnMeta } from '../project-format/types';
import { columnFormat, editFormat, readCell } from '../reading/cells';
import { callInput, defineOperation, readNumber, readObject, readString } from './define';
import { withRowIdentity } from './row-identity';
import { followEditedKey } from './source-key';
import { emptyRows, ROW_LIMIT_SENTENCE, sourceColumnNames } from './source-rows';
import {
  type AnyOperationDef,
  type NoticedProject,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

/** A `data.setCells` input: where the block starts and its text, row by row. */
export interface SetCellsInput {
  /** The top-left cell: `row` is a source row index, `column` a source column name. */
  start: { row: number; column: string };
  /**
   * The text of each cell, row by row, left to right from `start`. Rows past the last source row
   * add rows; columns past the last column add columns named "Column N".
   */
  cells: string[][];
}

/**
 * The block of cell text at `cells`: a non-empty list of non-empty rows of text.
 * @throws {OperationInputError} Naming “cells” otherwise.
 */
function readCellBlock(input: unknown): string[][] {
  const cells = isPlainObject(input) ? input.cells : undefined;
  const isBlock =
    Array.isArray(cells) &&
    cells.length > 0 &&
    cells.every(
      (row) =>
        Array.isArray(row) && row.length > 0 && row.every((text) => typeof text === 'string'),
    );
  if (!isBlock) throw new OperationInputError('“cells” must be a list of rows of text.');
  return cells.map((row: string[]) => [...row]);
}

/**
 * Parses a `data.setCells` input.
 * @throws {OperationInputError} Naming the field that does not parse.
 */
export function readSetCells(input: unknown): SetCellsInput {
  readObject(input, 'start');
  const row = readNumber(input, ['start', 'row']);
  if (!Number.isInteger(row) || row < 0)
    throw new OperationInputError('“start.row” must be a row index of 0 or more.');
  const column = readString(input, ['start', 'column']);
  return { start: { row, column }, cells: readCellBlock(input) };
}

/**
 * The undo label: "Edit Rate, row 6" for one cell, "Clear 4 cells" for a block of empty text,
 * and "Paste 12 cells" for any other block.
 * @throws Never.
 */
export function setCellsLabel({ start, cells }: SetCellsInput): string {
  const count = cells.reduce((total, row) => total + row.length, 0);
  if (count === 1) return `Edit ${start.column}, row ${start.row + 1}`;
  const cleared = cells.every((row) => row.every((text) => text === ''));
  return `${cleared ? 'Clear' : 'Paste'} ${count} cells`;
}

/**
 * The index of the block's first column among the source's data columns.
 * @throws {OperationRefusedError} When the column is the row identity or not in the source.
 */
function startColumnIndex(project: StudioProject, columns: readonly string[], column: string) {
  if (
    column === lockedIdentityField(project) ||
    project.sourceFields?.[column]?.role === 'identity'
  )
    throw new OperationRefusedError(
      'This column is set by the import and can’t be edited. Edit another column instead.',
    );
  const index = columns.indexOf(column);
  if (index < 0)
    throw new OperationRefusedError(
      `“${column}” is not in the table. Choose a column in the table to edit.`,
    );
  return index;
}

/** `count` new column names "Column N", counting on from the data columns and skipping taken names. */
function newColumnNames(columns: readonly string[], count: number): string[] {
  const taken = new Set(columns);
  const names: string[] = [];
  for (let number = columns.length + 1; names.length < count; number++) {
    const name = `Column ${number}`;
    if (!taken.has(name)) names.push(name);
  }
  return names;
}

/**
 * The value of every cell in the block, row by row, each read in its column's format; a new
 * column reads as text.
 * @throws {CellReadError} With the cell sentence for the first value, in reading order, that
 * does not read.
 */
function readBlock(
  project: StudioProject,
  targets: readonly string[],
  cells: readonly string[][],
): (number | string | null)[][] {
  const formats = targets.map((column) =>
    project.source.some((row) => Object.hasOwn(row, column))
      ? columnFormat(
          fieldType(project.source, column, project.sourceFields),
          project.columns?.[column]?.format,
        )
      : undefined,
  );
  return cells.map((row) =>
    row.map((text, index) => readCell(text, editFormat(text, formats[index]), targets[index])),
  );
}

/** The project's metadata with an empty text column for each name in `added`. */
function withAddedColumns(project: StudioProject, added: readonly string[]): StudioProject {
  if (added.length === 0) return project;
  const entries = <T>(value: T) => Object.fromEntries(added.map((name) => [name, value]));
  return {
    ...project,
    sourceFields: { ...project.sourceFields, ...entries({ type: 'text' as const }) },
    columns: { ...project.columns, ...entries<ColumnMeta>({}) },
  };
}

/**
 * The source with `values` written from row `top` across `targets`, grown by empty rows when the
 * block runs past the end, and every row given a null for each added column.
 * @throws Never.
 */
function writtenSource(
  project: StudioProject,
  edit: { top: number; targets: readonly string[]; added: readonly string[]; values: unknown[][] },
  newId: OperationContext['newId'],
): DataRow[] {
  const { top, targets, added, values } = edit;
  const missing = Math.max(0, top + values.length - project.source.length);
  const grown = [
    ...project.source,
    ...emptyRows(project, sourceColumnNames(project), missing, newId),
  ];
  const blank = Object.fromEntries(added.map((name) => [name, null]));
  return grown.map((row, index) => {
    const written = values[index - top];
    const next: DataRow = added.length ? { ...row, ...blank } : row;
    if (!written) return next;
    const cells = Object.fromEntries(written.map((value, c) => [targets[c], value]));
    return { ...next, ...cells };
  });
}

/**
 * The project with `source` and the recipe replayed, after the same table check
 * `data.editSource` runs, so bad interval bounds are refused here too.
 * @throws {OperationRefusedError} With the engine's sentences when the rows fail the check.
 * @throws {ProjectFormatError} When the recipe or chart no longer fits the source.
 */
function preparedWithSource(project: StudioProject, source: DataRow[]): StudioProject {
  const checked = validateSpec({
    type: 'table',
    data: source,
    fields: project.sourceFields,
    columns: project.sourceColumns ?? [],
  });
  if (!checked.valid)
    throw new OperationRefusedError(checked.errors.map(({ message }) => message).join('\n'));
  // Writing the same values back leaves the rows as the query returned them.
  if (sameJson(source, project.source))
    return prepareProject({ ...project, source }, project.recipe);
  const { dataOrigin: _origin, ...edited } = project;
  return prepareProject({ ...edited, source }, project.recipe);
}

/**
 * Checks only keys the block writes, so an added, unfinished row can stay empty while its
 * other cells are edited. Compare the final rows so a paste may swap two existing keys.
 * @throws {OperationRefusedError} When an edited visible key is empty or another row uses it.
 */
function checkEditedKeys(
  project: StudioProject,
  source: DataRow[],
  targets: readonly string[],
  top: number,
  values: readonly unknown[][],
): void {
  const key = project.sourceKey;
  if (!key || project.sourceFields?.[key]?.role === 'identity') return;
  const label = project.sourceFields?.[key]?.label ?? key;
  const column = targets.indexOf(key);
  if (column < 0) return;
  const counts = new Map<string, number>();
  for (const row of source) {
    const value = String(row[key] ?? '');
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  for (const [index, row] of values.entries()) {
    if (column >= row.length) continue;
    const value = String(source[top + index][key] ?? '');
    if (!value.trim())
      throw new OperationRefusedError(
        `Each row needs a ${label}. Enter one that no other row uses.`,
      );
    if ((counts.get(value) ?? 0) > 1)
      throw new OperationRefusedError(
        `Another row already uses “${value}”. Each ${label} must be different.`,
      );
  }
}

/**
 * The project with the block written and the recipe replayed.
 * @throws {OperationRefusedError} When the block starts in the row identity column or a column
 * the source lacks, or would take the table past the 20,000-row limit, or when the written rows fail the table check.
 * @throws {CellReadError} With the cell sentence when a value does not read in its column's format.
 * @throws {ProjectFormatError} When the recipe or chart no longer fits the source.
 */
export function setCells(
  project: StudioProject,
  { start, cells }: SetCellsInput,
  context: OperationContext,
): StudioProject | NoticedProject {
  const columns = sourceColumnNames(project);
  const left = startColumnIndex(project, columns, start.column);
  if (Math.max(project.source.length, start.row + cells.length) > MAX_IMPORT_ROWS)
    throw new OperationRefusedError(ROW_LIMIT_SENTENCE);
  const width = Math.max(...cells.map((row) => row.length));
  const existing = columns.slice(left, left + width);
  const added = newColumnNames(columns, width - existing.length);
  const targets = [...existing, ...added];
  const values = readBlock(project, targets, cells);
  const withColumns = withAddedColumns(project, added);
  const addressed =
    start.row + cells.length > project.source.length
      ? withRowIdentity(withColumns, context)
      : withColumns;
  const source = writtenSource(
    addressed,
    { top: start.row, targets, added, values },
    context.newId,
  );
  checkEditedKeys(addressed, source, targets, start.row, values);
  const losses: string[] = [];
  const edited = preparedWithSource(followEditedKey(addressed, source, targets, losses), source);
  return losses.length ? { project: edited, notice: [...new Set(losses)].join(' ') } : edited;
}

/** Every operation in this module, registered by `registry.ts`. */
export const sourceCellOperations = [
  defineOperation({
    name: 'data.setCells',
    callInput: callInput<SetCellsInput>(),
    parse: readSetCells,
    label: setCellsLabel,
    run: setCells,
  }),
] as const satisfies readonly AnyOperationDef[];
