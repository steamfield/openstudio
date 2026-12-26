/**
 * `data.insertRows` and `data.deleteRows`: adding empty source rows with fresh identity values,
 * and deleting rows by identity value, so undo brings back the same identities. Also the two
 * row facts `data.setCells` shares when a paste runs past the last row: the source's data
 * columns, and how a new empty row is made.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { MAX_IMPORT_ROWS } from '../document';
import {
  lockedIdentityField,
  prepareProject,
  type StudioProject,
  sourceIdentityField,
} from '../project';
import { isPlainObject } from '../project-format/fields';
import { callInput, defineOperation, readNumber } from './define';
import { withRowIdentity } from './row-identity';
import {
  type AnyOperationDef,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

/** The most rows one `data.insertRows` call adds. */
const MAX_INSERTED_ROWS = 1000;

/** The refusal when an edit would take the source past Studio's row limit. */
export const ROW_LIMIT_SENTENCE =
  'These rows would exceed the 20,000-row limit. Delete rows to make room, then try again.';

/** A `data.insertRows` input. Label: "Add a row", "Add 3 rows". */
export interface InsertRowsInput {
  /** The source index the first new row takes; `source.length` appends. */
  at: number;
  /** How many empty rows to add, 1 to 1000. */
  count: number;
}

/** A `data.deleteRows` input. Label: "Delete row 4", "Delete 3 rows". */
export interface DeleteRowsInput {
  /** The identity values of the rows to delete. */
  rows: string[];
}

/**
 * The source's columns in first-seen order, without the identity field: the columns the grid
 * shows and a paste walks across.
 * @throws Never.
 */
export function sourceColumnNames(project: StudioProject): string[] {
  const identity = lockedIdentityField(project);
  return [...new Set(project.source.flatMap(Object.keys))].filter(
    (column) => column !== identity && project.sourceFields?.[column]?.role !== 'identity',
  );
}

/**
 * `count` rows that are empty (null) in each of `columns`, each with a new identity value from
 * `newId` when the source has an identity field.
 * @throws Never.
 */
export function emptyRows(
  project: StudioProject,
  columns: readonly string[],
  count: number,
  newId: OperationContext['newId'],
): DataRow[] {
  const identity = lockedIdentityField(project);
  return Array.from({ length: count }, () => {
    const row: DataRow = identity ? { [identity]: newId() } : {};
    for (const column of columns) row[column] = null;
    return row;
  });
}

/**
 * Parses a `data.insertRows` input.
 * @throws {OperationInputError} Naming “at” or “count” when it is not a whole number in range.
 */
function readInsertRows(input: unknown): InsertRowsInput {
  const at = readNumber(input, 'at');
  if (!Number.isInteger(at) || at < 0)
    throw new OperationInputError('“at” must be a row index of 0 or more.');
  const count = readNumber(input, 'count');
  if (!Number.isInteger(count) || count < 1 || count > MAX_INSERTED_ROWS)
    throw new OperationInputError(`“count” must be a whole number from 1 to ${MAX_INSERTED_ROWS}.`);
  return { at, count };
}

/**
 * Parses a `data.deleteRows` input.
 * @throws {OperationInputError} Naming “rows” unless it is a non-empty list of text.
 */
function readDeleteRows(input: unknown): DeleteRowsInput {
  const rows = isPlainObject(input) ? input.rows : undefined;
  const isIdList =
    Array.isArray(rows) && rows.length > 0 && rows.every((id) => typeof id === 'string');
  if (!isIdList)
    throw new OperationInputError('“rows” must be a non-empty list of row identity values.');
  return { rows: [...rows] };
}

/**
 * The project with `count` empty rows at `at`, each with a new identity value from
 * `context.newId()`, and the recipe replayed.
 * @throws {OperationRefusedError} With the row limit and how to make room, or where to add
 * rows when `at` is past the end.
 * @throws {ProjectFormatError} When the recipe or chart no longer fits the source.
 */
export function insertRows(
  project: StudioProject,
  { at, count }: InsertRowsInput,
  context: OperationContext,
): StudioProject {
  if (at > project.source.length)
    throw new OperationRefusedError(
      `Rows can’t be added beyond the end of the table. Add them at row ${project.source.length + 1} or earlier.`,
    );
  if (project.source.length + count > MAX_IMPORT_ROWS)
    throw new OperationRefusedError(ROW_LIMIT_SENTENCE);
  const addressed = withRowIdentity(project, context);
  const { source, dataOrigin: _origin, ...edited } = addressed;
  const added = emptyRows(addressed, sourceColumnNames(addressed), count, context.newId);
  const next = [...source.slice(0, at), ...added, ...source.slice(at)];
  return prepareProject({ ...edited, source: next }, addressed.recipe);
}

/**
 * The project without the rows whose identity values are listed, and the recipe replayed.
 * @throws {OperationRefusedError} With a next step for a row no longer in the table, or
 * when deleting would leave no rows.
 * @throws {ProjectFormatError} When the recipe or chart no longer fits the source.
 */
export function deleteRows(project: StudioProject, { rows }: DeleteRowsInput): StudioProject {
  const identity = sourceIdentityField(project);
  const known = new Set(identity ? project.source.map((row) => String(row[identity])) : []);
  const unknown = rows.find((id) => !known.has(id));
  if (unknown !== undefined)
    throw new OperationRefusedError(
      `That row is no longer in the table. Select a row in the table and try again.`,
    );
  const gone = new Set(rows);
  const next = project.source.filter((row) => !gone.has(String(row[identity ?? ''])));
  if (next.length === 0)
    throw new OperationRefusedError('A table needs at least one row. Clear the cells instead.');
  const { dataOrigin: _origin, ...edited } = project;
  return prepareProject({ ...edited, source: next }, project.recipe);
}

/** "Delete row 4" for one row, by its number in the source; "Delete 3 rows" for several. */
function deleteRowsLabel({ rows }: DeleteRowsInput, project: StudioProject): string {
  if (rows.length > 1) return `Delete ${rows.length} rows`;
  const identity = sourceIdentityField(project) ?? '';
  const index = project.source.findIndex((row) => String(row[identity]) === rows[0]);
  return `Delete row ${index + 1}`;
}

/** Every operation in this module, registered by `registry.ts`. */
export const sourceRowOperations = [
  defineOperation({
    name: 'data.insertRows',
    callInput: callInput<InsertRowsInput>(),
    parse: readInsertRows,
    label: ({ count }) => (count === 1 ? 'Add a row' : `Add ${count} rows`),
    run: insertRows,
  }),
  defineOperation({
    name: 'data.deleteRows',
    callInput: callInput<DeleteRowsInput>(),
    parse: readDeleteRows,
    label: deleteRowsLabel,
    run: deleteRows,
  }),
] as const satisfies readonly AnyOperationDef[];
