/**
 * `data.insertRows` and `data.deleteRows`: adding empty source rows with fresh identity values,
 * and deleting rows by identity value, so undo brings back the same identities. Lane 3/b
 * implements both and lists them in `sourceRowOperations`, which `registry.ts` already registers.
 */

import type { StudioProject } from '../project';
import type { AnyOperationDef, OperationContext } from './types';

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
 * The project with `count` empty rows at `at`, each with a new identity value from
 * `context.newId()`, and the recipe replayed.
 * @throws {OperationRefusedError} "Studio accepts up to 20,000 rows." when the rows would pass the limit.
 * @throws {Error} "not implemented" until lane 3/b.
 */
export function insertRows(
  _project: StudioProject,
  _input: InsertRowsInput,
  _context: OperationContext,
): StudioProject {
  throw new Error('not implemented: data.insertRows (lane 3/b)');
}

/**
 * The project without the rows whose identity values are listed, and the recipe replayed.
 * @throws {OperationRefusedError} "Keep at least one data row." when every row is listed, and
 * "Row … is not in the data." for an unknown identity value.
 * @throws {Error} "not implemented" until lane 3/b.
 */
export function deleteRows(_project: StudioProject, _input: DeleteRowsInput): StudioProject {
  throw new Error('not implemented: data.deleteRows (lane 3/b)');
}

/** Every operation in this module, registered by `registry.ts`. Empty until lane 3/b. */
export const sourceRowOperations: readonly AnyOperationDef[] = [];
