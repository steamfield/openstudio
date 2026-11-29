/**
 * `data.setCells`: writes a block of cell text into the source, each value read in its column's
 * format, as one undo step. The phase 3 scaffold implements one cell inside the table, which is
 * what the grid's cell editor sends; lane 3/a adds blocks, rows and columns past the end, and the
 * row limit.
 */

import { fieldType } from '../document';
import { prepareProject, type StudioProject, sourceIdentityField } from '../project';
import { isPlainObject } from '../project-format/fields';
import { columnFormat, readCell } from '../reading/cells';
import { defineOperation, readNumber, readObject, readString } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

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
 * The project with the block written and the recipe replayed. Implemented for one cell inside
 * the table.
 * @throws {OperationRefusedError} When the cell is in the row identity column.
 * @throws {CellReadError} With the cell sentence when the text does not read in the column's format.
 * @throws {Error} "not implemented" for a block of more than one cell, or a cell past the last
 * row or column, until lane 3/a.
 * @throws {ProjectFormatError} When the recipe or chart no longer fits the source.
 */
export function setCells(project: StudioProject, { start, cells }: SetCellsInput): StudioProject {
  const { source, sourceFields } = project;
  const { row, column } = start;
  if (column === sourceIdentityField(project) || sourceFields?.[column]?.role === 'identity')
    throw new OperationRefusedError('The row identity cannot be edited.');
  const inside =
    row < source.length && source.some((sourceRow) => Object.hasOwn(sourceRow, column));
  if (cells.length !== 1 || cells[0].length !== 1 || !inside)
    throw new Error('not implemented: data.setCells writes one cell inside the table until 3/a');
  const format = columnFormat(
    fieldType(source, column, sourceFields),
    project.columns?.[column]?.format,
  );
  const value = readCell(cells[0][0], format, column);
  const next = source.map((sourceRow, index) =>
    index === row ? { ...sourceRow, [column]: value } : sourceRow,
  );
  return prepareProject({ ...project, source: next }, project.recipe);
}

/** Every operation in this module, registered by `registry.ts`. */
export const sourceCellOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: 'data.setCells',
    parse: readSetCells,
    label: setCellsLabel,
    run: setCells,
  }),
];
